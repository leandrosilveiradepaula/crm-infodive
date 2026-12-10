import { createHash } from 'node:crypto';
import { symmetricDecrypt } from 'better-auth/crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAuthApi } from '../src/api/auth';
import { createMailApi, createMailOAuthCallback } from '../src/api/mail';
import { MICROSOFT_CALLBACK_PATH } from '../src/contracts/auth';
import { MAIL_REVOKE_URL } from '../src/contracts/mail';
import type { Actor, ActorTransaction } from '../src/db/actor';
import { runWithRequestContext, type BackendRequestContext } from '../src/lib/request-context';
import type { MailAccount, MailAccountRepository } from '../src/repositories/mail-account-repository';
import { createMailConnectionService, MailReconnectRequiredError } from '../src/services/MailConnectionService';

const TENANT_ID = '11111111-2222-4333-8444-555555555555';
const OID = '77777777-2222-4333-8444-555555555555';
const OTHER_OID = '88888888-2222-4333-8444-555555555555';
const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_ID = 'bbbbbbbb-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_USER_ID = 'cccccccc-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BASE_URL = 'https://crm.example.invalid';
const SECRET = 'synthetic-better-auth-secret-at-least-32-characters';
const ENV = {
    BETTER_AUTH_SECRET: SECRET,
    BETTER_AUTH_URL: BASE_URL,
    MS_TENANT_ID: TENANT_ID,
    MS_CLIENT_ID: 'synthetic-client-id',
    MS_CLIENT_SECRET: 'synthetic-client-secret',
};

const actor = (userId = USER_ID, role: string = 'vendedor') =>
    ({ userId, organizationId: ORG_ID, role }) as unknown as Actor;

function idToken(claims: Record<string, unknown>) {
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${part({ alg: 'RS256' })}.${part(claims)}.synthetic-signature`;
}

function tokenResponse(overrides: Record<string, unknown> = {}) {
    return Response.json({
        access_token: 'synthetic-access-token',
        refresh_token: 'synthetic-refresh-token',
        id_token: idToken({ tid: TENANT_ID, oid: OID, name: 'Pessoa Sintética', email: 'pessoa@example.invalid' }),
        expires_in: 3600,
        scope: 'openid profile https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/Mail.Send',
        ...overrides,
    });
}

function createFakeStore() {
    const accounts = new Map<string, MailAccount>();
    const audit: Array<{ actorId: string; action: string; after: unknown; before: unknown }> = [];
    const actorOf = (tx: ActorTransaction) => (tx as unknown as { actorId: string }).actorId;
    let sequence = 0;
    const repository: MailAccountRepository = {
        async findMicrosoftIdentity(tx) {
            return { authUserId: `auth-${actorOf(tx)}`, oid: actorOf(tx) === USER_ID ? OID : OTHER_OID };
        },
        async findMailAccount(tx) {
            return accounts.get(actorOf(tx)) ?? null;
        },
        async saveMailAccount(tx, _identity, tokens) {
            sequence += 1;
            accounts.set(actorOf(tx), { id: `account-${sequence}`, ...tokens });
        },
        async updateMailTokens(tx, id, tokens) {
            const current = accounts.get(actorOf(tx));
            if (!current || current.id !== id) return false;
            accounts.set(actorOf(tx), { ...current, ...tokens });
            return true;
        },
        async deleteMailAccount(tx) {
            return accounts.delete(actorOf(tx));
        },
    };
    return {
        accounts,
        audit,
        repository,
        runWithActor: async <T>(who: Actor, work: (tx: ActorTransaction) => Promise<T>) =>
            work({ actorId: who.userId } as unknown as ActorTransaction),
        appendAudit: async (tx: ActorTransaction, event: { action: string; after: unknown; before: unknown }) => {
            audit.push({ actorId: actorOf(tx), ...event });
        },
    };
}

function createCookieContext(initial: Record<string, string> = {}) {
    const jar = new Map(Object.entries(initial));
    const options = new Map<string, unknown>();
    const ctx: BackendRequestContext = {
        getCookie: (name) => jar.get(name),
        setCookie: (name, value, opts) => { jar.set(name, value); options.set(name, opts); },
        deleteCookie: (name) => { jar.delete(name); },
        getAllCookies: () => [...jar].map(([name, value]) => ({ name, value })),
        getHeader: () => undefined,
    };
    return { ctx, jar, options };
}

let now: Date;
let store: ReturnType<typeof createFakeStore>;
const fetchMock = vi.fn<typeof fetch>();

function service() {
    return createMailConnectionService({
        env: ENV,
        repository: store.repository,
        runWithActor: store.runWithActor,
        appendAudit: store.appendAudit,
        now: () => now,
    });
}

async function connect(who = actor()) {
    const started = await service().startConnection(who);
    const state = new URL(started.url).searchParams.get('state')!;
    await service().completeConnection(who, { intent: started.intent, state, code: 'synthetic-code' });
}

beforeEach(() => {
    now = new Date('2026-12-10T12:00:00Z');
    store = createFakeStore();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => tokenResponse());
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('SITE_URL', BASE_URL);
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('consentimento de e-mail separado do login (AD-14)', () => {
    it('pede offline_access, Mail.Read e Mail.Send no tenant da Infodive, com PKCE', async () => {
        const { url } = await service().startConnection(actor());
        const parsed = new URL(url);

        expect(parsed.origin + parsed.pathname)
            .toBe(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/authorize`);
        expect(parsed.searchParams.get('scope')!.split(' ')).toEqual(
            ['openid', 'profile', 'offline_access', 'Mail.Read', 'Mail.Send'],
        );
        expect(parsed.searchParams.get('redirect_uri')).toBe(`${BASE_URL}${MICROSOFT_CALLBACK_PATH}`);
        expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
        expect(parsed.searchParams.get('state')).toMatch(/^mail\.[A-Za-z0-9_-]{43}$/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('troca o código com o verificador PKCE e grava os tokens criptografados', async () => {
        const started = await service().startConnection(actor());
        const authorize = new URL(started.url);
        await service().completeConnection(actor(), {
            intent: started.intent, state: authorize.searchParams.get('state')!, code: 'synthetic-code',
        });

        const [endpoint, init] = fetchMock.mock.calls[0];
        expect(endpoint).toBe(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`);
        const body = new URLSearchParams(String(init!.body));
        expect(body.get('grant_type')).toBe('authorization_code');
        expect(body.get('code')).toBe('synthetic-code');
        expect(createHash('sha256').update(body.get('code_verifier')!).digest('base64url'))
            .toBe(authorize.searchParams.get('code_challenge'));

        const saved = store.accounts.get(USER_ID)!;
        expect(saved.accessToken).not.toContain('synthetic-access-token');
        expect(saved.refreshToken).not.toContain('synthetic-refresh-token');
        await expect(symmetricDecrypt({ key: SECRET, data: saved.accessToken! })).resolves.toBe('synthetic-access-token');
        await expect(symmetricDecrypt({ key: SECRET, data: saved.refreshToken! })).resolves.toBe('synthetic-refresh-token');
        expect(saved.accessTokenExpiresAt).toEqual(new Date('2026-12-10T13:00:00Z'));
    });

    it('audita a conexão sem registrar token', async () => {
        await connect();

        expect(store.audit).toEqual([expect.objectContaining({ action: 'mail.connected', actorId: USER_ID })]);
        expect(JSON.stringify(store.audit)).not.toContain('synthetic-access-token');
        expect(JSON.stringify(store.audit)).not.toContain('synthetic-refresh-token');
    });

    it.each([
        ['outra conta Microsoft', { id_token: idToken({ tid: TENANT_ID, oid: OTHER_OID }) }, 'identity'],
        ['outro tenant', { id_token: idToken({ tid: OTHER_OID, oid: OID }) }, 'identity'],
        ['sem Mail.Send', { scope: 'openid profile Mail.Read' }, 'consent'],
        ['sem refresh token', { refresh_token: undefined }, 'consent'],
    ])('recusa %s sem gravar nada', async (_label, overrides, reason) => {
        fetchMock.mockImplementation(async () => tokenResponse(overrides));

        await expect(connect()).rejects.toMatchObject({ reason });
        expect(store.accounts.size).toBe(0);
        expect(store.audit).toEqual([]);
    });

    it('recusa intenção de outro Usuário, com state trocado ou vencida, sem chamar a Microsoft', async () => {
        const started = await service().startConnection(actor());
        const state = new URL(started.url).searchParams.get('state')!;
        const attempt = (who: Actor, input: { intent?: string; state: string }) =>
            service().completeConnection(who, { code: 'synthetic-code', ...input });

        await expect(attempt(actor(OTHER_USER_ID), { intent: started.intent, state }))
            .rejects.toMatchObject({ reason: 'connection' });
        await expect(attempt(actor(), { intent: started.intent, state: 'mail.outro' }))
            .rejects.toMatchObject({ reason: 'connection' });
        await expect(attempt(actor(), { intent: 'adulterado', state }))
            .rejects.toMatchObject({ reason: 'connection' });
        now = new Date('2026-12-10T12:10:01Z');
        await expect(attempt(actor(), { intent: started.intent, state }))
            .rejects.toMatchObject({ reason: 'connection' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('trata a recusa do consentimento na tela da Microsoft', async () => {
        const started = await service().startConnection(actor());
        const state = new URL(started.url).searchParams.get('state')!;

        await expect(service().completeConnection(actor(), { intent: started.intent, state, error: 'access_denied' }))
            .rejects.toMatchObject({ reason: 'consent' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('recusa papel sem permissão de e-mail em todas as operações (NFR-2)', async () => {
        const outsider = actor(USER_ID, 'visitante');

        await expect(service().startConnection(outsider)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service().completeConnection(outsider, { state: 'mail.x' })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service().getStatus(outsider)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service().disconnect(outsider)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service().getAccess(outsider)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
    });
});

describe('uso do token guardado', () => {
    it('mostra a conta conectada a partir do id_token', async () => {
        await expect(service().getStatus(actor())).resolves.toEqual({ connected: false, account: null });
        await connect();

        await expect(service().getStatus(actor())).resolves.toEqual({
            connected: true,
            account: { displayName: 'Pessoa Sintética', email: 'pessoa@example.invalid', userPrincipalName: null },
        });
    });

    it('usa o token válido sem chamar a Microsoft e renova quando vence', async () => {
        await connect();
        fetchMock.mockClear();

        await expect(service().getAccess(actor())).resolves.toMatchObject({ accessToken: 'synthetic-access-token' });
        expect(fetchMock).not.toHaveBeenCalled();

        now = new Date('2026-12-10T12:59:30Z');
        fetchMock.mockImplementation(async () => tokenResponse({
            access_token: 'renewed-access-token', refresh_token: 'rotated-refresh-token', id_token: undefined,
        }));
        await expect(service().getAccess(actor())).resolves.toMatchObject({ accessToken: 'renewed-access-token' });

        const body = new URLSearchParams(String(fetchMock.mock.calls[0][1]!.body));
        expect(body.get('grant_type')).toBe('refresh_token');
        expect(body.get('refresh_token')).toBe('synthetic-refresh-token');
        const saved = store.accounts.get(USER_ID)!;
        await expect(symmetricDecrypt({ key: SECRET, data: saved.refreshToken! })).resolves.toBe('rotated-refresh-token');
        // A renovação sem id_token preserva a identidade mostrada na tela.
        expect(saved.idToken).toBeTruthy();
    });

    it('pede reconexão quando não há conexão ou a Microsoft revogou o acesso', async () => {
        await expect(service().getAccess(actor())).rejects.toBeInstanceOf(MailReconnectRequiredError);

        await connect();
        fetchMock.mockImplementation(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
        await expect(service().getAccess(actor(), { forceRefresh: true })).rejects.toBeInstanceOf(MailReconnectRequiredError);
    });

    it('não recria a conexão quando a renovação termina depois de desconectar', async () => {
        await connect();
        fetchMock.mockImplementation(async () => {
            store.accounts.delete(USER_ID);
            return tokenResponse();
        });

        await expect(service().getAccess(actor(), { forceRefresh: true })).rejects.toBeInstanceOf(MailReconnectRequiredError);
        expect(store.accounts.size).toBe(0);
    });

    it('desconectar apaga o token, audita e informa como revogar na Microsoft', async () => {
        await connect();

        await expect(service().disconnect(actor())).resolves.toEqual({ disconnected: true, revokeUrl: MAIL_REVOKE_URL });
        expect(MAIL_REVOKE_URL).toBe('https://myapps.microsoft.com');
        expect(store.accounts.size).toBe(0);
        expect(store.audit.map((event) => event.action)).toEqual(['mail.connected', 'mail.disconnected']);

        await service().disconnect(actor());
        expect(store.audit).toHaveLength(2);
    });
});

describe('/api/crm/mail e retorno da Microsoft', () => {
    const rpc = (op: string, origin: string | null = BASE_URL, args: unknown[] = []) =>
        new Request(`${BASE_URL}/api/crm/mail`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
            body: JSON.stringify({ op, args }),
        });
    const api = () => createMailApi({ requestActor: async () => actor(), connection: service(), env: ENV });

    it.each(['connect', 'disconnect', 'getConnection'])('%s recusa outra origem', async (op) => {
        for (const origin of ['https://untrusted.invalid', null]) {
            const response = await api()(rpc(op, origin));
            expect(response.status).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN_ORIGIN' } });
        }
    });

    it('não aceita argumentos extras', async () => {
        const response = await api()(rpc('connect', BASE_URL, [{ userId: OTHER_USER_ID }]));
        expect(response.status).toBe(400);
    });

    it('connect devolve a URL e guarda a intenção em cookie restrito ao retorno', async () => {
        const { ctx, jar, options } = createCookieContext();
        const response = await runWithRequestContext(ctx, () => api()(rpc('connect')));

        expect(await response.json()).toMatchObject({ ok: true, data: { url: expect.stringContaining('state=mail.') } });
        expect(jar.get('crm_mail_oauth')).toBeTruthy();
        expect(options.get('crm_mail_oauth')).toMatchObject({
            httpOnly: true, secure: true, sameSite: 'lax', path: MICROSOFT_CALLBACK_PATH, maxAge: 600,
        });
    });

    it('o retorno conclui a conexão, apaga a intenção e volta para a caixa de entrada', async () => {
        const started = await service().startConnection(actor());
        const state = new URL(started.url).searchParams.get('state')!;
        const { ctx } = createCookieContext({ crm_mail_oauth: started.intent });
        const callback = createMailOAuthCallback({ requestActor: async () => actor(), connection: service(), env: ENV });

        const response = await runWithRequestContext(ctx, () => handleAuthApi(
            new Request(`${BASE_URL}${MICROSOFT_CALLBACK_PATH}?code=synthetic-code&state=${state}`),
            { mailCallback: callback, getAuth: () => { throw new Error('login não deve ser chamado'); } },
        ));

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(`${BASE_URL}/inbox`);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(response.headers.getSetCookie().join()).toMatch(/crm_mail_oauth=;.*Max-Age=0/);
        expect(store.accounts.has(USER_ID)).toBe(true);
    });

    it('o retorno com consentimento negado explica o motivo e não grava', async () => {
        const started = await service().startConnection(actor());
        const state = new URL(started.url).searchParams.get('state')!;
        const { ctx } = createCookieContext({ crm_mail_oauth: started.intent });
        const callback = createMailOAuthCallback({ requestActor: async () => actor(), connection: service(), env: ENV });

        const response = await runWithRequestContext(ctx, () => callback(
            new Request(`${BASE_URL}${MICROSOFT_CALLBACK_PATH}?error=access_denied&state=${state}`),
        ));

        expect(response.headers.get('location')).toBe(`${BASE_URL}/inbox?mail_error=consent`);
        expect(store.accounts.size).toBe(0);
    });

    it('o retorno sem sessão do CRM vai para o login', async () => {
        const callback = createMailOAuthCallback({
            requestActor: async () => { throw new Error('sem sessão'); }, connection: service(), env: ENV,
        });
        const response = await callback(new Request(`${BASE_URL}${MICROSOFT_CALLBACK_PATH}?code=x&state=mail.y`));

        expect(response.headers.get('location')).toBe(`${BASE_URL}/login`);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
