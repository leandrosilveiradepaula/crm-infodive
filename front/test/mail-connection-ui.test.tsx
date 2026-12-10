import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    status: vi.fn(),
    toastError: vi.fn(),
}));

vi.mock('@crm/back/api/mail', () => ({ getMailConnectionStatus: mocks.status }));
vi.mock('@/lib/next-request-adapter', () => ({ runWithNextContext: (fn: () => unknown) => fn() }));
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));

import InboxPage from '@/app/(dashboard)/inbox/page';
import { ConnectEmailButton } from '@/components/settings/ConnectEmailButton';

const renderInbox = async (query: Record<string, string> = {}) =>
    render(await InboxPage({ searchParams: Promise.resolve(query) }));

const assign = vi.fn();
const originalLocation = window.location;

beforeEach(() => {
    vi.resetAllMocks();
    mocks.status.mockResolvedValue({ connected: false, account: null });
    Object.defineProperty(window, 'location', { configurable: true, value: { assign } });
});

afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

describe('conexão do Outlook na caixa de entrada', () => {
    it('só oferece conectar quando o Usuário ainda não conectou', async () => {
        await renderInbox();

        expect(screen.getByRole('heading', { name: 'Conecte sua conta Office 365' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Conectar Office 365/ })).toBeEnabled();
    });

    it('explica como revogar na Microsoft depois de desconectar', async () => {
        await renderInbox({ mail_disconnected: '1' });

        expect(screen.getByRole('status')).toHaveTextContent('O CRM apagou o acesso ao seu e-mail');
        expect(screen.getByRole('link', { name: 'myapps.microsoft.com' }))
            .toHaveAttribute('href', 'https://myapps.microsoft.com');
    });

    it.each([
        ['consent', /precisa das permissões de ler e enviar/],
        ['identity', /mesma conta Microsoft/],
        ['connection', /Não foi possível concluir a conexão/],
    ])('mostra o motivo da falha %s', async (reason, message) => {
        await renderInbox({ mail_error: reason });

        expect(screen.getByRole('alert')).toHaveTextContent(message);
    });

    it('ignora um motivo desconhecido vindo da URL', async () => {
        await renderInbox({ mail_error: '<script>' });

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('informa indisponibilidade em vez de fingir que está desconectado', async () => {
        mocks.status.mockRejectedValue(new Error('database down'));
        await renderInbox();

        expect(screen.queryByRole('button', { name: /Conectar Office 365/ })).not.toBeInTheDocument();
        expect(screen.getByText('Não foi possível verificar a sessão e a conexão de e-mail.')).toBeInTheDocument();
    });
});

describe('ConnectEmailButton', () => {
    it('pede a conexão à API do CRM e leva o Usuário à Microsoft', async () => {
        const url = 'https://login.microsoftonline.com/synthetic/authorize';
        const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true, data: { url } }));
        vi.stubGlobal('fetch', fetchMock);

        render(<ConnectEmailButton />);
        await userEvent.setup().click(screen.getByRole('button', { name: /Conectar Office 365/ }));

        await waitFor(() => expect(assign).toHaveBeenCalledWith(url));
        const [endpoint, init] = fetchMock.mock.calls[0];
        expect(endpoint).toBe('/api/crm/mail');
        expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ op: 'connect', args: [] }) });
    });

    it('mostra o erro do servidor e libera o botão', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(
            { ok: false, error: { code: 'CRM_FORBIDDEN', message: 'Sem permissão para esta operação.' } },
            { status: 403 },
        )));

        render(<ConnectEmailButton />);
        await userEvent.setup().click(screen.getByRole('button', { name: /Conectar Office 365/ }));

        await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Sem permissão para esta operação.'));
        expect(screen.getByRole('button', { name: /Conectar Office 365/ })).toBeEnabled();
        expect(assign).not.toHaveBeenCalled();
    });
});
