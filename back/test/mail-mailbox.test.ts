import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMailApi } from '../src/api/mail';
import type { Actor, ActorTransaction } from '../src/db/actor';
import { MailTokenError } from '../src/lib/microsoft-mail-oauth';
import { MailReconnectRequiredError, type MailConnectionService } from '../src/services/MailConnectionService';
import { createContactSuggestionService } from '../src/services/ContactSuggestionService';
import { createMailService } from '../src/services/MailService';

const idempotency = vi.hoisted(() => new Map<string, { request_hash: string; response_status: number; response_body: string }>());
vi.mock('../src/repositories/idempotency-repository', () => ({
    lockIdempotencyKey: async () => undefined,
    deleteExpiredIdempotencyKeys: async () => undefined,
    findIdempotencyResponse: async (_tx: unknown, operation: string, keyHash: string) => idempotency.get(operation + keyHash),
    storeIdempotencyResponse: async (_tx: unknown, input: {
        operation: string; keyHash: string; requestHash: string; response: { status: number; body: string };
    }) => {
        idempotency.set(input.operation + input.keyHash, {
            request_hash: input.requestHash, response_status: input.response.status, response_body: input.response.body,
        });
    },
}));

const BASE_URL = 'https://crm.example.invalid';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_ID = 'bbbbbbbb-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONNECTION_ID = 'a'.repeat(64);
const ACCOUNT = { displayName: 'Pessoa Sintética', email: 'pessoa@example.invalid', userPrincipalName: null };
const MESSAGE = {
    id: 'AA/==',
    from: { emailAddress: { address: 'cliente@example.invalid', name: 'Cliente' } },
    subject: 'Assunto sigiloso',
    bodyPreview: 'Prévia sigilosa',
    receivedDateTime: '2026-12-01T12:00:00Z',
};
const SUGGESTION_ID = 'cccccccc-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACCOUNT_ID = 'dddddddd-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OUTGOING = { to: 'destino@example.invalid', subject: 'Assunto reservado', body: 'Corpo reservado' };

const actor = (role = 'vendedor') => ({ userId: USER_ID, organizationId: ORG_ID, role }) as unknown as Actor;

const tx = { transaction: async <T>(work: (inner: unknown) => Promise<T>) => work(tx) } as unknown as ActorTransaction;
const withActor = async <T>(_actor: Actor, work: (inner: ActorTransaction) => Promise<T>) => work(tx);

const fetchMock = vi.fn<typeof fetch>();
const getAccess = vi.fn<MailConnectionService['getAccess']>();
const appendAudit = vi.fn(async () => undefined);
const suggestions = vi.hoisted(() => ({
    findKnownAddresses: vi.fn(), insertSuggestions: vi.fn(), listPendingSuggestions: vi.fn(),
    lockPendingSuggestion: vi.fn(), recordDecision: vi.fn(),
}));
vi.mock('../src/repositories/contact-suggestions-repository', () => suggestions);
const createContact = vi.fn();
const logs: string[] = [];

function api(role?: string) {
    const connection = { getAccess } as unknown as MailConnectionService;
    const mailbox = createMailService({ connection, appendAudit });
    return createMailApi({
        requestActor: async () => actor(role),
        connection,
        mailbox,
        suggestions: createContactSuggestionService({
            mailbox, runWithActor: withActor, contacts: { createInTransaction: createContact },
        }),
        withActor,
    });
}

async function call(op: string, args: unknown[] = [], options: { key?: string; origin?: string | null; role?: string } = {}) {
    const origin = options.origin === undefined ? BASE_URL : options.origin;
    const response = await api(options.role)(new Request(`${BASE_URL}/api/crm/mail`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(origin ? { Origin: origin } : {}),
            ...(options.key ? { 'Idempotency-Key': options.key } : {}),
        },
        body: JSON.stringify({ op, args }),
    }));
    return { status: response.status, headers: response.headers, body: await response.json() };
}

const graphPage = (value: unknown[], extra: Record<string, unknown> = {}) => Response.json({ value, ...extra });
const sentUrl = (index = 0) => String(fetchMock.mock.calls[index][0]);

beforeEach(() => {
    idempotency.clear();
    logs.length = 0;
    vi.resetAllMocks();
    getAccess.mockResolvedValue({ accessToken: 'synthetic-access-token', connectionId: CONNECTION_ID, account: ACCOUNT });
    suggestions.findKnownAddresses.mockResolvedValue(new Set());
    suggestions.insertSuggestions.mockImplementation(async (_tx, senders: unknown[]) => senders.length);
    suggestions.lockPendingSuggestion.mockResolvedValue({ id: SUGGESTION_ID, name: 'Ana', email: 'ana@example.invalid' });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('SITE_URL', BASE_URL);
    vi.stubEnv('SESSION_SECRET', 'synthetic-mail-cursor-key-for-tests-only');
    vi.stubEnv('CRM_REQUEST_HASH_SECRET', 'synthetic-request-hash-secret-at-least-32-chars');
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
        vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { logs.push(args.map(String).join(' ')); });
    }
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

const OPERATIONS: Array<[string, unknown[]]> = [
    ['listMessages', [{ folder: 'inbox' }]],
    ['getMessage', ['abc']],
    ['sendMessage', [OUTGOING]],
    ['refreshContactSuggestions', []],
];

describe('proteções comuns da caixa de e-mail', () => {
    it.each(OPERATIONS)('%s recusa outra origem antes de qualquer chamada', async (op, args) => {
        for (const origin of ['https://untrusted.invalid', null]) {
            const result = await call(op, args, { origin, key: 'key-1' });
            expect(result.status).toBe(403);
            expect(result.body.error.code).toBe('CRM_FORBIDDEN_ORIGIN');
        }
        expect(getAccess).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(OPERATIONS)('%s recusa papel sem permissão de e-mail (NFR-2)', async (op, args) => {
        const result = await call(op, args, { role: 'visitante', key: 'key-1' });

        expect(result.status).toBe(403);
        expect(result.body.error.code).toBe('CRM_FORBIDDEN');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(OPERATIONS)('%s pede reconexão sem chamar o Graph quando não há conexão', async (op, args) => {
        getAccess.mockRejectedValue(new MailReconnectRequiredError());

        const result = await call(op, args, { key: 'key-1' });

        expect(result.status).toBe(409);
        expect(result.body.error.code).toBe('CRM_MAIL_NOT_CONNECTED');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('avisa indisponibilidade quando a Microsoft não renova o token', async () => {
        getAccess.mockRejectedValue(new MailTokenError(false));

        const result = await call('listMessages', [{ folder: 'inbox' }]);

        expect(result.status).toBe(502);
        expect(result.body.error.code).toBe('CRM_MAIL_UNAVAILABLE');
    });

    it.each([
        ['listMessages', [{ folder: 'https://untrusted.invalid' }]],
        ['listMessages', [{ folder: 'inbox', userId: USER_ID }]],
        ['getMessage', ['../other']],
        ['sendMessage', [{ ...OUTGOING, to: 'a@b.com, c@d.com' }]],
        ['sendMessage', [{ ...OUTGOING, subject: '  ' }]],
        ['sendMessage', [{ ...OUTGOING, body: 'x'.repeat(100_001) }]],
        ['sendMessage', [{ ...OUTGOING, from: 'outro@example.invalid' }]],
    ])('%s recusa entrada fora do contrato', async (op, args) => {
        const result = await call(op, args, { key: 'key-1' });

        expect(result.status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('leitura pelo Graph', () => {
    it('lista a pasta com o token guardado e não deixa o navegador guardar a resposta', async () => {
        fetchMock.mockResolvedValue(graphPage([MESSAGE]));

        const result = await call('listMessages', [{ folder: 'sent' }]);

        expect(result.status).toBe(200);
        expect(result.headers.get('cache-control')).toBe('private, no-store');
        expect(result.body.data).toMatchObject({
            account: ACCOUNT, hasMore: false, nextCursor: null,
            emails: [{ id: 'AA/==', subject: 'Assunto sigiloso', sender: { email: 'cliente@example.invalid' } }],
        });
        expect(sentUrl()).toContain(`${GRAPH}/me/mailFolders/sentitems/messages?`);
        expect(fetchMock.mock.calls[0][1]!.headers).toMatchObject({ Authorization: 'Bearer synthetic-access-token' });
    });

    it('pagina só com o cursor selado da mesma pasta e da mesma conexão', async () => {
        const link = `${GRAPH}/me/mailFolders/inbox/messages?$top=30&$skiptoken=opaque%2Bvalue`;
        fetchMock.mockResolvedValueOnce(graphPage([MESSAGE], { '@odata.nextLink': link }));
        const first = await call('listMessages', [{ folder: 'inbox' }]);
        const cursor = first.body.data.nextCursor as string;
        expect(cursor).not.toContain('graph.microsoft.com');

        fetchMock.mockResolvedValueOnce(graphPage([{ ...MESSAGE, id: 'second' }]));
        const second = await call('listMessages', [{ folder: 'inbox', cursor }]);
        expect(second.body.data.emails[0].id).toBe('second');
        expect(sentUrl(1)).toBe(link);

        expect((await call('listMessages', [{ folder: 'sent', cursor }])).status).toBe(400);
        getAccess.mockResolvedValue({ accessToken: 't', connectionId: 'b'.repeat(64), account: ACCOUNT });
        expect((await call('listMessages', [{ folder: 'inbox', cursor }])).status).toBe(400);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('não segue uma continuação para fora do Graph', async () => {
        fetchMock.mockResolvedValue(graphPage([MESSAGE], { '@odata.nextLink': 'https://untrusted.invalid/next' }));

        const result = await call('listMessages', [{ folder: 'inbox' }]);

        expect(result.body.data).toMatchObject({ hasMore: true, nextCursor: null });
    });

    it('abre a mensagem em texto puro pelo id codificado', async () => {
        fetchMock.mockResolvedValue(Response.json({ ...MESSAGE, body: { contentType: 'text', content: 'Corpo real' } }));

        const result = await call('getMessage', ['AA/==']);

        expect(result.body.data).toMatchObject({ id: 'AA/==', body: 'Corpo real', truncated: false });
        expect(sentUrl()).toContain('/me/messages/AA%2F%3D%3D?');
    });

    it.each([
        ['HTML', () => Response.json({ ...MESSAGE, body: { contentType: 'html', content: '<script></script>' } }), 502, 'CRM_MAIL_UNAVAILABLE'],
        ['outra mensagem', () => Response.json({ ...MESSAGE, id: 'x', body: { contentType: 'text', content: '' } }), 502, 'CRM_MAIL_UNAVAILABLE'],
        ['inexistente', () => new Response(null, { status: 404 }), 404, 'CRM_NOT_FOUND'],
        ['limite', () => new Response(null, { status: 429 }), 429, 'CRM_RATE_LIMITED'],
        ['sem permissão', () => new Response(null, { status: 403 }), 409, 'CRM_MAIL_NOT_CONNECTED'],
        ['falha do Graph', () => new Response(null, { status: 503 }), 502, 'CRM_MAIL_UNAVAILABLE'],
    ])('traduz resposta %s do Graph', async (_label, response, status, code) => {
        fetchMock.mockImplementation(async () => response());

        const result = await call('getMessage', ['AA/==']);

        expect(result.status).toBe(status);
        expect(result.body.error.code).toBe(code);
    });

    it('renova o token uma vez quando o Graph recusa e repete a leitura', async () => {
        getAccess.mockResolvedValueOnce({ accessToken: 'old', connectionId: CONNECTION_ID, account: ACCOUNT })
            .mockResolvedValueOnce({ accessToken: 'new', connectionId: CONNECTION_ID, account: ACCOUNT });
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(graphPage([MESSAGE]));

        const result = await call('listMessages', [{ folder: 'inbox' }]);

        expect(result.status).toBe(200);
        expect(getAccess.mock.calls[1][1]).toMatchObject({ forceRefresh: true });
        expect(fetchMock.mock.calls[1][1]!.headers).toMatchObject({ Authorization: 'Bearer new' });
    });

    it('guarda só nome e endereço do remetente, sem assunto nem corpo', async () => {
        fetchMock.mockResolvedValue(graphPage([
            { ...MESSAGE, from: { emailAddress: { address: 'ANA@Example.invalid', name: 'Ana' } } },
        ]));

        const result = await call('refreshContactSuggestions');

        expect(result.body.data).toEqual({ created: 1, skipped: 0, processed: 1 });
        expect(suggestions.insertSuggestions).toHaveBeenCalledWith(tx, [{ email: 'ana@example.invalid', name: 'Ana' }]);
        expect(logs.join(' ')).not.toContain('example.invalid');
    });

    it('não sugere endereço já conhecido nem a própria caixa', async () => {
        fetchMock.mockResolvedValue(graphPage([
            MESSAGE,
            { ...MESSAGE, id: 'BB==', from: { emailAddress: { address: ACCOUNT.email, name: 'Eu' } } },
        ]));
        suggestions.findKnownAddresses.mockResolvedValue(new Set(['cliente@example.invalid']));

        const result = await call('refreshContactSuggestions');

        expect(result.body.data).toEqual({ created: 0, skipped: 1, processed: 1 });
        expect(suggestions.insertSuggestions).toHaveBeenCalledWith(tx, []);
    });

    it('não confirma sugestões quando a gravação falha', async () => {
        fetchMock.mockResolvedValue(graphPage([MESSAGE]));
        suggestions.insertSuggestions.mockRejectedValue(new Error('falha sintética'));

        const result = await call('refreshContactSuggestions');

        expect(result.status).toBe(500);
        expect(result.body.ok).toBe(false);
    });
});

describe('decisão das sugestões', () => {
    const approve = (role?: string) =>
        call('approveContactSuggestion', [{ id: SUGGESTION_ID, account_id: ACCOUNT_ID }], { role });

    it('aprova criando o Contato na Conta escolhida, na mesma transação da decisão', async () => {
        const result = await approve();

        expect(result.body.data).toEqual({ id: SUGGESTION_ID, status: 'approved' });
        expect(createContact).toHaveBeenCalledWith(actor(), tx,
            { account_id: ACCOUNT_ID, name: 'Ana', email: 'ana@example.invalid' });
        expect(suggestions.recordDecision).toHaveBeenCalledWith(tx, expect.objectContaining({ id: SUGGESTION_ID }), 'approved');
        expect(getAccess).not.toHaveBeenCalled();
    });

    it('não cria Contato quando o endereço já é conhecido', async () => {
        suggestions.findKnownAddresses.mockResolvedValue(new Set(['ana@example.invalid']));

        const result = await approve();

        expect(result.status).toBe(409);
        expect(createContact).not.toHaveBeenCalled();
        expect(suggestions.recordDecision).not.toHaveBeenCalled();
    });

    it('não grava a decisão quando o Contato não é criado', async () => {
        createContact.mockRejectedValue(new Error('falha sintética'));

        const result = await approve();

        expect(result.status).toBe(500);
        expect(suggestions.recordDecision).not.toHaveBeenCalled();
    });

    it('recusa a aprovação por Operações, que não cria Contato (NFR-2)', async () => {
        const result = await approve('operacoes');

        expect(result.status).toBe(403);
        expect(suggestions.lockPendingSuggestion).not.toHaveBeenCalled();
        expect(createContact).not.toHaveBeenCalled();
    });

    it.each([['rejectContactSuggestion', 'rejected'], ['ignoreContactSender', 'ignored']])(
        '%s grava a decisão sem criar Contato, inclusive por Operações', async (op, status) => {
            const result = await call(op, [SUGGESTION_ID], { role: 'operacoes' });

            expect(result.body.data).toEqual({ id: SUGGESTION_ID, status });
            expect(suggestions.recordDecision).toHaveBeenCalledWith(tx, expect.objectContaining({ id: SUGGESTION_ID }), status);
            expect(createContact).not.toHaveBeenCalled();
        });

    it.each([
        ['getContactSuggestions', []],
        ['approveContactSuggestion', [{ id: SUGGESTION_ID, account_id: ACCOUNT_ID }]],
        ['rejectContactSuggestion', [SUGGESTION_ID]],
        ['ignoreContactSender', [SUGGESTION_ID]],
    ] as Array<[string, unknown[]]>)('%s recusa outra origem e papel sem e-mail', async (op, args) => {
        expect((await call(op, args, { origin: 'https://untrusted.invalid' })).body.error.code).toBe('CRM_FORBIDDEN_ORIGIN');
        expect((await call(op, args, { role: 'visitante' })).body.error.code).toBe('CRM_FORBIDDEN');
        expect(suggestions.listPendingSuggestions).not.toHaveBeenCalled();
        expect(suggestions.recordDecision).not.toHaveBeenCalled();
    });

    it('não aceita dados do Contato nem da Conta nova vindos do cliente', async () => {
        const result = await call('approveContactSuggestion',
            [{ id: SUGGESTION_ID, account_id: ACCOUNT_ID, email: 'forjado@example.invalid' }]);

        expect(result.body.error.code).toBe('CRM_VALIDATION');
        expect(createContact).not.toHaveBeenCalled();
    });
});

describe('envio', () => {
    const send = (key?: string, message = OUTGOING) => call('sendMessage', [message], { key });
    const accepted = () => new Response(null, { status: 202 });

    it('exige Idempotency-Key', async () => {
        const result = await send();

        expect(result.status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('envia pelo Graph e salva em Enviados', async () => {
        fetchMock.mockImplementation(async () => accepted());

        const result = await send('key-1');

        expect(result.body).toEqual({ ok: true, data: { accepted: true, deliveryConfirmed: false } });
        expect(sentUrl()).toBe(`${GRAPH}/me/sendMail`);
        expect(JSON.parse(String(fetchMock.mock.calls[0][1]!.body))).toEqual({
            message: {
                subject: 'Assunto reservado',
                body: { contentType: 'Text', content: 'Corpo reservado' },
                toRecipients: [{ emailAddress: { address: 'destino@example.invalid' } }],
            },
            saveToSentItems: true,
        });
    });

    it('lê e renova o token na mesma transação do envio', async () => {
        fetchMock.mockImplementation(async () => accepted());

        await send('key-1');

        expect(getAccess.mock.calls[0][1]).toMatchObject({ tx });
    });

    it('a mesma chave devolve a mesma resposta sem enviar de novo', async () => {
        fetchMock.mockImplementation(async () => accepted());

        const first = await send('key-1');
        const second = await send('key-1');

        expect(second.body).toEqual(first.body);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect((await send('key-1', { ...OUTGOING, body: 'Outro texto' })).status).toBe(409);
    });

    it.each([
        ['sem resposta', async () => { throw new Error('timeout'); }],
        ['erro 500', async () => new Response(null, { status: 500 })],
    ])('envio %s fica como não confirmado e a mesma chave nunca reenvia', async (_label, graph) => {
        fetchMock.mockImplementation(graph);

        const first = await send('key-1');
        fetchMock.mockImplementation(async () => accepted());
        const retry = await send('key-1');

        expect(first.status).toBe(409);
        expect(first.body.error.code).toBe('CRM_MAIL_SEND_UNCONFIRMED');
        expect(retry.body).toEqual(first.body);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it.each([
        [400, 'CRM_VALIDATION'],
        [403, 'CRM_MAIL_NOT_CONNECTED'],
        [429, 'CRM_RATE_LIMITED'],
    ])('recusa %s da Microsoft informa que nada foi enviado', async (status, code) => {
        fetchMock.mockImplementation(async () => new Response(null, { status }));

        const result = await send('key-1');

        expect(result.body.error.code).toBe(code);
    });

    it('audita o envio sem destinatário, assunto ou corpo', async () => {
        fetchMock.mockImplementation(async () => accepted());

        await send('key-1');

        expect(appendAudit).toHaveBeenCalledWith(tx, {
            action: 'mail.sent', entity: 'profiles', entity_id: USER_ID, before: null, after: null,
        });
    });

    it('não grava nem registra em log o conteúdo dos e-mails', async () => {
        fetchMock.mockImplementationOnce(async () => accepted());
        await send('key-1');
        fetchMock.mockImplementationOnce(async () => { throw new Error(`falha em ${OUTGOING.body}`); });
        await send('key-2');
        fetchMock.mockImplementationOnce(async () => graphPage([MESSAGE, MESSAGE]));
        await call('listMessages', [{ folder: 'inbox' }]);

        const persisted = JSON.stringify([...idempotency.values(), appendAudit.mock.calls.map((args) => (args as unknown[])[1])]);
        for (const secret of ['destino@example.invalid', 'reservado', 'sigilos', 'cliente@example.invalid']) {
            expect(persisted).not.toContain(secret);
            expect(logs.join('\n')).not.toContain(secret);
        }
    });
});
