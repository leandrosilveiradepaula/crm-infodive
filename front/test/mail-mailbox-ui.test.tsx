import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api-clients/contacts', () => ({
    getContactSuggestions: vi.fn(async () => []),
    getAccountsForSelect: vi.fn(async () => []),
    rejectContactSuggestion: vi.fn(),
    ignoreContactForever: vi.fn(),
    approveContactSuggestion: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { ComposeEmailModal } from '@/components/email/ComposeEmailModal';
import { EmailClient } from '@/components/email/EmailClient';

const SUMMARY = {
    id: 'msg-1', sender: { name: 'Cliente Sintético', email: 'cliente@example.invalid', avatar: '' },
    subject: 'Orçamento', preview: 'Prévia', date: '2026-12-01T12:00:00Z', read: true, labels: [], hasAttachment: false,
};
const PAGE = {
    emails: [SUMMARY], hasMore: false, nextCursor: null,
    account: { displayName: 'Pessoa Sintética', email: 'pessoa@example.invalid', userPrincipalName: null },
};

const ok = (data: unknown) => Response.json({ ok: true, data });
const fail = (code: string, message: string, status: number) =>
    Response.json({ ok: false, error: { code, message } }, { status });

const fetchMock = vi.fn<typeof fetch>();
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({
    url: String(url),
    ...(JSON.parse(String(init!.body)) as { op: string; args: unknown[] }),
    key: (init!.headers as Record<string, string>)['Idempotency-Key'],
}));

beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});

afterEach(() => vi.unstubAllGlobals());

describe('caixa de e-mail', () => {
    it('lista, abre e prepara a resposta usando só a API do CRM', async () => {
        fetchMock.mockImplementation(async (_url, init) => {
            const { op } = JSON.parse(String(init!.body));
            return op === 'getMessage' ? ok({ ...SUMMARY, body: 'Corpo da mensagem sintética', truncated: false }) : ok(PAGE);
        });
        const user = userEvent.setup();
        render(<EmailClient />);

        await user.click(await screen.findByRole('button', { name: /Orçamento/ }));
        expect(await screen.findByText('Corpo da mensagem sintética')).toBeInTheDocument();
        expect(screen.getByText(/Pessoa Sintética/)).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Responder' }));
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByLabelText('Para')).toHaveValue('cliente@example.invalid');
        expect(within(dialog).getByLabelText('Assunto')).toHaveValue('Re: Orçamento');
        expect(calls().map(({ url, op, args }) => [url, op, args])).toEqual([
            ['/api/crm/mail', 'listMessages', [{ folder: 'inbox' }]],
            ['/api/crm/mail', 'getMessage', ['msg-1']],
        ]);
    });

    it('pede para conectar quando a Microsoft não aceita mais a conexão', async () => {
        fetchMock.mockImplementation(async () => fail('CRM_MAIL_NOT_CONNECTED', 'Reconecte sua conta Office 365.', 409));

        render(<EmailClient />);

        expect(await screen.findByRole('heading', { name: 'Conecte sua conta Office 365' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Desconectar conta' })).toBeEnabled();
    });

    it('mostra o erro em vez de uma caixa vazia', async () => {
        fetchMock.mockImplementation(async () => fail('CRM_MAIL_UNAVAILABLE', 'Não foi possível falar com a Microsoft. Tente novamente.', 502));

        render(<EmailClient />);

        expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível falar com a Microsoft');
        expect(screen.queryByText('Nenhuma mensagem nesta consulta.')).not.toBeInTheDocument();
    });
});

describe('envio', () => {
    async function compose() {
        const user = userEvent.setup();
        const onClose = vi.fn();
        render(<ComposeEmailModal isOpen onClose={onClose} />);
        await user.type(screen.getByLabelText('Para'), 'destino@example.invalid');
        await user.type(screen.getByLabelText('Assunto'), 'Proposta');
        await user.type(screen.getByLabelText('Mensagem'), 'Texto');
        const submit = async () => {
            const before = fetchMock.mock.calls.length;
            await user.click(screen.getByRole('button', { name: 'Enviar' }));
            await waitFor(() => expect(fetchMock.mock.calls.length).toBe(before + 1));
        };
        return { user, onClose, submit };
    }

    it('envia com Idempotency-Key e fecha quando a Microsoft aceita', async () => {
        fetchMock.mockImplementation(async () => ok({ accepted: true, deliveryConfirmed: false }));
        const { onClose, submit } = await compose();

        await submit();

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(calls()[0]).toMatchObject({
            op: 'sendMessage',
            args: [{ to: 'destino@example.invalid', subject: 'Proposta', body: 'Texto' }],
            key: expect.stringMatching(/^[0-9a-f-]{36}$/),
        });
    });

    it('repete a mesma chave quando não houve resposta do CRM, para não enviar duas vezes', async () => {
        fetchMock.mockRejectedValue(new TypeError('network'));
        const { submit } = await compose();

        await submit();
        await screen.findByRole('alert');
        await submit();

        expect(calls()[1].key).toBe(calls()[0].key);
    });

    it('usa chave nova depois de uma recusa do servidor ou quando o texto muda', async () => {
        fetchMock.mockImplementation(async () => fail('CRM_MAIL_SEND_UNCONFIRMED', 'A Microsoft não confirmou o envio.', 409));
        const { user, submit, onClose } = await compose();

        await submit();
        expect(await screen.findByRole('alert')).toHaveTextContent('A Microsoft não confirmou o envio.');
        await submit();
        fetchMock.mockRejectedValue(new TypeError('network'));
        await submit();
        await screen.findByText(/Não foi possível conectar ao CRM/);
        await user.type(screen.getByLabelText('Mensagem'), ' revisado');
        await submit();

        const keys = calls().map((call) => call.key);
        expect(new Set(keys).size).toBe(4);
        expect(onClose).not.toHaveBeenCalled();
    });
});
