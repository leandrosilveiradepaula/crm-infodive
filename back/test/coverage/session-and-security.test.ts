import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
    requireSessionContext: vi.fn(),
    createServerClient: vi.fn(),
    createAdminClient: vi.fn(),
    createSupabaseClient: vi.fn(),
}));

vi.mock('../../src/lib/auth-server', () => ({
    requireSessionContext: mocked.requireSessionContext,
}));

vi.mock('../../src/utils/supabase/server', () => ({
    createClient: mocked.createServerClient,
}));

vi.mock('../../src/lib/supabase/admin', () => ({
    createAdminClient: mocked.createAdminClient,
}));

vi.mock('@supabase/supabase-js', () => ({
    createClient: mocked.createSupabaseClient,
}));

import { getSessionSecret } from '../../src/lib/session-secret';
import { defaultSession, getSessionOptions } from '../../src/lib/session-options';
import { getSession } from '../../src/lib/session';
import {
    runWithRequestContext,
    type BackendRequestContext,
    type CookieWriteOptions,
} from '../../src/lib/request-context';
import {
    confirmedStorageLinkRejection,
    queueRejectedStorageUpload,
    reserveStorageUpload,
} from '../../src/lib/storage-upload-intent';
import { beginMailboxConnection } from '../../src/lib/mail-connect';
import { createDomainRpcHandler } from '../../src/api/rpc-handler';
import { CrmApiError } from '../../src/contracts/api-rpc';
import { getAdminDb, getUserScopedDb, type AdminDb } from '../../src/lib/supabase/context';

const VALID_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const USER = '11111111-1111-4111-8111-111111111111';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ENTITY = '22222222-2222-4222-8222-222222222222';
const INTENT = '33333333-3333-4333-8333-333333333333';

function createMemoryContext() {
    const cookies = new Map<string, string>();
    const writes: Array<{ name: string; value: string; options?: CookieWriteOptions }> = [];
    const ctx: BackendRequestContext = {
        getCookie: (name) => cookies.get(name),
        setCookie: (name, value, options) => {
            cookies.set(name, value);
            writes.push({ name, value, options });
        },
        deleteCookie: (name) => {
            cookies.delete(name);
        },
        getAllCookies: () => Array.from(cookies.entries()).map(([name, value]) => ({ name, value })),
        getHeader: () => undefined,
    };
    return { ctx, cookies, writes };
}

describe('session secret, options and request-scoped session', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.unstubAllEnvs();
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('fails closed when SESSION_SECRET is missing or shorter than 32 chars', () => {
        vi.stubEnv('SESSION_SECRET', '');
        expect(() => getSessionSecret()).toThrow(/SESSION_SECRET/);
        vi.stubEnv('SESSION_SECRET', 'short-secret-under-32');
        expect(() => getSessionSecret()).toThrow(/SESSION_SECRET/);
        vi.stubEnv('SESSION_SECRET', VALID_SECRET);
        expect(getSessionSecret()).toBe(VALID_SECRET);
    });

    it('builds secure iron-session options dynamically at runtime', () => {
        vi.stubEnv('SESSION_SECRET', VALID_SECRET);
        vi.stubEnv('NODE_ENV', 'production');
        const options = getSessionOptions();
        expect(options.password).toBe(VALID_SECRET);
        expect(options.cookieName).toBe('crm_iron_session');
        expect(options.cookieOptions).toEqual({
            secure: true,
            httpOnly: true,
            sameSite: 'lax',
        });
    });

    it('returns default unauthenticated session and persists cookies via RequestContext', async () => {
        vi.stubEnv('SESSION_SECRET', VALID_SECRET);
        const { ctx, writes } = createMemoryContext();

        const session = await runWithRequestContext(ctx, async () => {
            const s = await getSession();
            expect(s.isLoggedIn).toBe(defaultSession.isLoggedIn);
            s.userId = USER;
            s.organizationId = ORG;
            s.isLoggedIn = true;
            await s.save();
            return s;
        });

        expect(session.isLoggedIn).toBe(true);
        expect(writes.some((w) => w.name === 'crm_iron_session' && w.value.length > 0)).toBe(true);
    });
});

describe('storage-upload-intent durability helpers', () => {
    it('reserves upload intent and rejects malformed or failed RPC receipts', async () => {
        const rpc = vi.fn().mockResolvedValueOnce({ data: { success: true, id: INTENT }, error: null });
        const db = { rpc } as unknown as AdminDb;

        const id = await reserveStorageUpload(db, {
            organizationId: ORG,
            userId: USER,
            entityType: 'deal',
            entityId: ENTITY,
            path: `${ORG}/deals/${ENTITY}/doc.pdf`,
        });

        expect(id).toBe(INTENT);
        expect(rpc).toHaveBeenCalledWith('crm_reserve_storage_upload', {
            p_org: ORG,
            p_actor: USER,
            p_type: 'deal',
            p_entity: ENTITY,
            p_path: `${ORG}/deals/${ENTITY}/doc.pdf`,
        });

        rpc.mockResolvedValueOnce({ data: { success: false }, error: null });
        await expect(
            reserveStorageUpload(db, {
                organizationId: ORG,
                userId: USER,
                entityType: 'account',
                entityId: ENTITY,
                path: `${ORG}/accounts/${ENTITY}/doc.pdf`,
            }),
        ).rejects.toThrow();
    });

    it('classifies definite database rejections vs ambiguous transport errors', () => {
        expect(confirmedStorageLinkRejection({ code: 'P0001' })).toBe(true);
        expect(confirmedStorageLinkRejection({ code: '42501' })).toBe(true);
        expect(confirmedStorageLinkRejection({ code: '22P02' })).toBe(true);
        expect(confirmedStorageLinkRejection({ code: '23505' })).toBe(true);
        expect(confirmedStorageLinkRejection({ code: '57014' })).toBe(false);
        expect(confirmedStorageLinkRejection(null)).toBe(false);
    });

    it('queues rejected storage upload and returns false safely on transport exception', async () => {
        const rpc = vi.fn()
            .mockResolvedValueOnce({ data: { success: true }, error: null })
            .mockRejectedValueOnce(new Error('network timeout'));
        const db = { rpc } as unknown as AdminDb;

        expect(await queueRejectedStorageUpload(db, ORG, USER, INTENT)).toBe(true);
        expect(await queueRejectedStorageUpload(db, ORG, USER, INTENT)).toBe(false);
    });
});

describe('mail-connect origin fail-closed validation', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.unstubAllEnvs();
        vi.stubEnv('SESSION_SECRET', VALID_SECRET);
        mocked.requireSessionContext.mockResolvedValue({ userId: USER, organizationId: ORG });
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('fails closed in non-development when no explicit CRM origin is configured', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SITE_URL', '');
        vi.stubEnv('APP_ORIGIN', '');
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');

        await expect(beginMailboxConnection()).rejects.toThrow('Endereço do CRM não configurado.');
    });

    it('rejects insecure HTTP origins in production and non-root paths', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SITE_URL', 'http://localhost:3000');
        await expect(beginMailboxConnection()).rejects.toThrow('Endereço do CRM inválido.');

        vi.stubEnv('SITE_URL', 'https://crm.example.invalid/subpath');
        await expect(beginMailboxConnection()).rejects.toThrow('Endereço do CRM inválido.');
    });

    it('starts Azure OAuth and stores bound mail intent cookie for valid HTTPS origin', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SITE_URL', 'https://crm.example.invalid');
        const signInWithOAuth = vi.fn().mockResolvedValue({
            data: { url: 'https://login.microsoftonline.com/authorize?state=ok' },
            error: null,
        });
        mocked.createServerClient.mockResolvedValue({ auth: { signInWithOAuth } });

        const { ctx, writes } = createMemoryContext();
        const url = await runWithRequestContext(ctx, () => beginMailboxConnection());

        expect(url).toBe('https://login.microsoftonline.com/authorize?state=ok');
        expect(signInWithOAuth).toHaveBeenCalledWith(
            expect.objectContaining({
                provider: 'azure',
                options: expect.objectContaining({
                    redirectTo: 'https://crm.example.invalid/auth/callback?next=/inbox',
                }),
            }),
        );
        expect(writes.some((w) => w.name === 'crm_mail_intent' && w.value.length > 0)).toBe(true);
    });
});

describe('createDomainRpcHandler dispatch and status classification', () => {
    beforeEach(() => vi.stubEnv('SITE_URL', 'https://crm.example.invalid'));
    afterEach(() => vi.unstubAllEnvs());
    const handler = createDomainRpcHandler('theme', {
        echo: async (a: string, b: number) => ({ a, b }),
        upload: async (id: string, formData: FormData) => ({
            id,
            field: formData.get('note'),
        }),
        failUnauth: async () => {
            throw new CrmApiError('CRM_UNAUTHENTICATED', 'Unauthorized: missing session');
        },
        failForbidden: async () => {
            throw new CrmApiError('CRM_FORBIDDEN', 'Forbidden: admin required');
        },
        failCustomStatus: async () => {
            const err = Object.assign(new Error('Conflict'), { status: 409 });
            throw err;
        },
    });

    it('rejects non-POST methods with 405, invalid JSON with 400, and unknown ops with 404', async () => {
        const res405 = await handler(new Request('https://crm.example.invalid/api/crm/test', { method: 'GET' }));
        expect(res405.status).toBe(405);

        const res400 = await handler(
            new Request('https://crm.example.invalid/api/crm/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{invalid-json',
            }),
        );
        expect(res400.status).toBe(400);

        const res404 = await handler(
            new Request('https://crm.example.invalid/api/crm/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ op: 'toString', args: [] }),
            }),
        );
        expect(res404.status).toBe(404);
    });

    it('dispatches JSON and multipart/form-data calls and classifies error status codes', async () => {
        const okRes = await handler(
            new Request('https://crm.example.invalid/api/crm/test', {
                method: 'POST',
                body: JSON.stringify({ op: 'echo', args: ['hello', 42] }),
                headers: { 'Content-Type': 'application/json', Origin: 'https://crm.example.invalid' },
            }),
        );
        expect(okRes.status).toBe(200);
        expect(await okRes.json()).toEqual({ ok: true, data: { a: 'hello', b: 42 } });

        const form = new FormData();
        form.set('__op', 'upload');
        form.set('__args', JSON.stringify([ENTITY]));
        form.set('note', 'attached');
        const formRes = await handler(
            new Request('https://crm.example.invalid/api/crm/test', { method: 'POST', body: form, headers: { Origin: 'https://crm.example.invalid' } }),
        );
        expect(formRes.status).toBe(200);
        expect(await formRes.json()).toEqual({ ok: true, data: { id: ENTITY, field: 'attached' } });

        const unauthRes = await handler(
            new Request('https://crm.example.invalid/api/crm/test', {
                method: 'POST',
                body: JSON.stringify({ op: 'failUnauth', args: [] }),
                headers: { 'Content-Type': 'application/json', Origin: 'https://crm.example.invalid' },
            }),
        );
        expect(unauthRes.status).toBe(401);

        const forbiddenRes = await handler(
            new Request('https://crm.example.invalid/api/crm/test', {
                method: 'POST',
                body: JSON.stringify({ op: 'failForbidden', args: [] }),
                headers: { 'Content-Type': 'application/json', Origin: 'https://crm.example.invalid' },
            }),
        );
        expect(forbiddenRes.status).toBe(403);

        const conflictRes = await handler(
            new Request('https://crm.example.invalid/api/crm/test', {
                method: 'POST',
                body: JSON.stringify({ op: 'failCustomStatus', args: [] }),
                headers: { 'Content-Type': 'application/json', Origin: 'https://crm.example.invalid' },
            }),
        );
        expect(conflictRes.status).toBe(409);
    });
});

describe('supabase context factory', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.unstubAllEnvs();
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('delegates getAdminDb() to createAdminClient()', () => {
        const fakeAdmin = { from: vi.fn() };
        mocked.createAdminClient.mockReturnValue(fakeAdmin);
        expect(getAdminDb()).toBe(fakeAdmin);
    });

    it('validates env vars and forwards Bearer token on getUserScopedDb()', () => {
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
        vi.stubEnv('SUPABASE_URL', '');
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
        vi.stubEnv('SUPABASE_ANON_KEY', '');
        expect(() => getUserScopedDb()).toThrow(/Supabase public URL or anon key/);

        vi.stubEnv('SUPABASE_URL', 'https://qa.supabase.co');
        vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key-synthetic');
        const fakeScoped = { from: vi.fn() };
        mocked.createSupabaseClient.mockReturnValue(fakeScoped);

        expect(getUserScopedDb('  jwt-token-123  ')).toBe(fakeScoped);
        expect(mocked.createSupabaseClient).toHaveBeenCalledWith(
            'https://qa.supabase.co',
            'anon-key-synthetic',
            expect.objectContaining({
                global: { headers: { Authorization: 'Bearer jwt-token-123' } },
            }),
        );
    });
});
