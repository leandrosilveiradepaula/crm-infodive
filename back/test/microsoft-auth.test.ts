import { randomUUID } from 'node:crypto';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAuthApi } from '../src/api/auth';
import { CRM_ERRORS } from '../src/contracts/api-rpc';
import {
    getMicrosoftAuthErrorMessage,
    MICROSOFT_AUTH_ERRORS,
    MICROSOFT_CALLBACK_PATH,
    MICROSOFT_SIGN_IN_PATH,
} from '../src/contracts/auth';
import { ActorUnavailableError, type Actor, type ActorIdentity } from '../src/db/actor';
import {
    parseMicrosoftIdTokenClaims,
    validateMicrosoftIdentityClaims,
} from '../src/domain/microsoft-identity';
import { EnvValidationError, parseMicrosoftAuthEnv } from '../src/lib/env';
import { createMicrosoftAuth } from '../src/services/AuthService';
import { enforceLoginRateLimit } from '../src/services/RateLimitService';

const TENANT_ID = '11111111-2222-4333-8444-555555555555';
const OTHER_TENANT_ID = '99999999-8888-4777-8666-555555555555';
const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BASE_URL = 'https://crm.example.invalid';
const REQUEST_HASH_SECRET = 'synthetic-request-hash-secret-at-least-32-chars';

const VALID_AUTH_ENV: Record<string, string> = {
    BETTER_AUTH_SECRET: 'synthetic-better-auth-secret-at-least-32-characters',
    BETTER_AUTH_URL: BASE_URL,
    MS_TENANT_ID: TENANT_ID,
    MS_CLIENT_ID: 'synthetic-ms-client-id',
    MS_CLIENT_SECRET: 'synthetic-ms-client-secret',
};

function createSyntheticIdToken(payload: Record<string, unknown>): string {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${header}.${body}.synthetic-signature`;
}

function buildCookieHeader(response: Response): string {
    return response.headers
        .getSetCookie()
        .map((cookie) => cookie.split(';')[0])
        .filter(Boolean)
        .join('; ');
}

function makeFakeActor(profileId: string, role: 'admin' | 'vendedor' | 'operacoes'): Actor {
    // Only tests without Postgres construct synthetic Actor values for mocked resolveActor.
    return Object.freeze({
        userId: profileId,
        organizationId: ORG_ID,
        role,
    }) as Actor;
}

describe('Microsoft Entra ID env validation (Story 4.1)', () => {
    it('accepts a valid tenant GUID and normalizes URL/GUID', () => {
        const parsed = parseMicrosoftAuthEnv({
            ...VALID_AUTH_ENV,
            MS_TENANT_ID: TENANT_ID.toUpperCase(),
            BETTER_AUTH_URL: `${BASE_URL}/`,
        });
        expect(parsed).toEqual({
            BETTER_AUTH_SECRET: VALID_AUTH_ENV.BETTER_AUTH_SECRET,
            BETTER_AUTH_URL: BASE_URL,
            MS_TENANT_ID: TENANT_ID,
            MS_CLIENT_ID: VALID_AUTH_ENV.MS_CLIENT_ID,
            MS_CLIENT_SECRET: VALID_AUTH_ENV.MS_CLIENT_SECRET,
        });
    });

    it.each(['common', 'COMMON', 'organizations', 'consumers', 'not-a-guid', ''])(
        'rejects disallowed or invalid MS_TENANT_ID (%s)',
        (tenantId) => {
            expect(() =>
                parseMicrosoftAuthEnv({ ...VALID_AUTH_ENV, MS_TENANT_ID: tenantId }),
            ).toThrow(EnvValidationError);
        },
    );

    it('rejects short secrets, invalid base URLs, and missing Microsoft credentials', () => {
        expect(() =>
            parseMicrosoftAuthEnv({
                BETTER_AUTH_SECRET: 'short',
                BETTER_AUTH_URL: 'https://crm.example.invalid/subpath',
                MS_TENANT_ID: TENANT_ID,
                MS_CLIENT_ID: '',
                MS_CLIENT_SECRET: '',
            }),
        ).toThrow(EnvValidationError);
    });
});

describe('Microsoft id_token claim validation (pure domain, AD-6)', () => {
    const validOid = '22222222-3333-4444-8555-666666666666';

    it('validates tid case-insensitively and ignores provider role/group claims', () => {
        const token = createSyntheticIdToken({
            tid: TENANT_ID.toUpperCase(),
            oid: validOid.toUpperCase(),
            email: 'VENDEDOR.UNO@EXAMPLE.INVALID',
            name: 'Synthetic Seller',
            roles: ['admin'],
            groups: ['super-admins'],
            email_verified: true,
        });

        const parsed = parseMicrosoftIdTokenClaims(token);
        expect(parsed).not.toBeNull();
        expect('roles' in (parsed as object)).toBe(false);
        expect('groups' in (parsed as object)).toBe(false);

        const validated = validateMicrosoftIdentityClaims(parsed, TENANT_ID);
        expect(validated).toEqual({
            ok: true,
            identity: {
                tid: TENANT_ID,
                oid: validOid,
                email: 'VENDEDOR.UNO@EXAMPLE.INVALID',
                name: 'Synthetic Seller',
                emailVerified: true,
            },
        });
    });

    it('does not fall back to preferred_username when optional email claim is absent', () => {
        const token = createSyntheticIdToken({
            tid: TENANT_ID,
            oid: validOid,
            preferred_username: 'upn-not-email@example.invalid',
            name: 'No Email Claim',
        });
        const parsed = parseMicrosoftIdTokenClaims(token);
        const validated = validateMicrosoftIdentityClaims(parsed, TENANT_ID);
        expect(validated).toEqual({
            ok: true,
            identity: {
                tid: TENANT_ID,
                oid: validOid,
                email: null,
                name: 'No Email Claim',
                emailVerified: false,
            },
        });
    });

    it('rejects missing tid, foreign tid (even with matching iss), and missing/invalid oid', () => {
        const missingTid = parseMicrosoftIdTokenClaims(
            createSyntheticIdToken({ oid: validOid, email: 'user@example.invalid' }),
        );
        expect(validateMicrosoftIdentityClaims(missingTid, TENANT_ID)).toMatchObject({
            ok: false,
            code: 'tenant_missing',
        });

        const foreignTid = parseMicrosoftIdTokenClaims(
            createSyntheticIdToken({
                iss: `https://login.microsoftonline.com/${TENANT_ID}/v2.0`,
                tid: OTHER_TENANT_ID,
                oid: validOid,
                email: 'user@example.invalid',
            }),
        );
        expect(validateMicrosoftIdentityClaims(foreignTid, TENANT_ID)).toMatchObject({
            ok: false,
            code: 'tenant_mismatch',
        });

        const missingOid = parseMicrosoftIdTokenClaims(
            createSyntheticIdToken({ tid: TENANT_ID, email: 'user@example.invalid' }),
        );
        expect(validateMicrosoftIdentityClaims(missingOid, TENANT_ID)).toMatchObject({
            ok: false,
            code: 'oid_missing',
        });

        const invalidOid = parseMicrosoftIdTokenClaims(
            createSyntheticIdToken({ tid: TENANT_ID, oid: 'not-a-uuid', email: 'user@example.invalid' }),
        );
        expect(validateMicrosoftIdentityClaims(invalidOid, TENANT_ID)).toMatchObject({
            ok: false,
            code: 'oid_missing',
        });
    });

    it('maps error codes to pt-BR messages including procure um Admin', () => {
        expect(getMicrosoftAuthErrorMessage('profile_inactive')).toContain('Procure um Admin');
        expect(getMicrosoftAuthErrorMessage('tenant_mismatch')).toBe(MICROSOFT_AUTH_ERRORS.tenant_mismatch);
        expect(getMicrosoftAuthErrorMessage('unknown_code')).toBe(MICROSOFT_AUTH_ERRORS.default);
        expect(getMicrosoftAuthErrorMessage(null)).toBeNull();
    });
});

describe('Better Auth Microsoft HTTP flow with mocked Entra provider (Story 4.1)', () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        vi.stubEnv('CRM_REQUEST_HASH_SECRET', REQUEST_HASH_SECRET);
        vi.stubEnv('CRM_TRUSTED_PROXY', 'vercel');
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    function setupHarness(options: {
        resolveActor?: (identity: ActorIdentity) => Promise<Actor>;
        rateLimitCounter?: (scope: 'login' | 'proposal_link' | 'signature', keyHash: string) => Promise<boolean>;
    } = {}) {
        const memoryDb: Record<string, Array<Record<string, unknown>>> = {
            user: [],
            session: [],
            account: [],
            verification: [],
        };
        const resolveActor = vi.fn(
            options.resolveActor
                ?? (async () => makeFakeActor(randomUUID(), 'vendedor')),
        );
        const auth = createMicrosoftAuth({
            env: VALID_AUTH_ENV,
            database: memoryAdapter(memoryDb),
            resolveActor,
        });
        const counter = options.rateLimitCounter ?? (async () => true);
        const invoke = (request: Request) =>
            handleAuthApi(request, {
                getAuth: () => auth,
                enforceRateLimit: (req) => enforceLoginRateLimit(req, counter),
            });

        return { memoryDb, resolveActor, auth, invoke };
    }

    async function startMicrosoftLogin(
        invoke: (request: Request) => Promise<Response>,
        headers: Record<string, string> = { 'x-vercel-forwarded-for': '192.0.2.10' },
    ) {
        const response = await invoke(
            new Request(`${BASE_URL}${MICROSOFT_SIGN_IN_PATH}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Origin: BASE_URL,
                    ...headers,
                },
                body: JSON.stringify({
                    provider: 'microsoft',
                    callbackURL: '/dashboard',
                    errorCallbackURL: '/login',
                    disableRedirect: true,
                }),
            }),
        );
        return response;
    }

    async function completeCallback(
        invoke: (request: Request) => Promise<Response>,
        signInResponse: Response,
        idTokenPayload: Record<string, unknown>,
    ) {
        const body = (await signInResponse.json()) as { url: string };
        const authUrl = new URL(body.url);
        const state = authUrl.searchParams.get('state');
        expect(state).toBeTruthy();

        const tokenEndpoint = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`;
        const idToken = createSyntheticIdToken(idTokenPayload);
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            expect(url).toBe(tokenEndpoint);
            return Response.json({
                token_type: 'Bearer',
                scope: 'openid profile email',
                expires_in: 3600,
                access_token: 'synthetic-access-token',
                id_token: idToken,
            });
        }) as unknown as typeof fetch;

        const callbackUrl = new URL(`${BASE_URL}${MICROSOFT_CALLBACK_PATH}`);
        callbackUrl.searchParams.set('code', 'synthetic-auth-code');
        callbackUrl.searchParams.set('state', state!);

        return invoke(
            new Request(callbackUrl.toString(), {
                method: 'GET',
                headers: {
                    Cookie: buildCookieHeader(signInResponse),
                },
            }),
        );
    }

    it('targets the configured tenant GUID (never common) and requests only openid profile email', async () => {
        const { invoke } = setupHarness();
        const response = await startMicrosoftLogin(invoke);

        expect(response.status).toBe(200);
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');

        const payload = (await response.json()) as { url: string };
        const authUrl = new URL(payload.url);
        expect(authUrl.origin).toBe('https://login.microsoftonline.com');
        expect(authUrl.pathname).toBe(`/${TENANT_ID}/oauth2/v2.0/authorize`);
        expect(authUrl.pathname).not.toContain('/common/');
        expect(authUrl.searchParams.get('client_id')).toBe(VALID_AUTH_ENV.MS_CLIENT_ID);
        expect(authUrl.searchParams.get('redirect_uri')).toBe(`${BASE_URL}${MICROSOFT_CALLBACK_PATH}`);

        const scopes = (authUrl.searchParams.get('scope') ?? '').split(/\s+/).filter(Boolean);
        expect(scopes).toEqual(['openid', 'profile', 'email']);
        expect(scopes).not.toContain('offline_access');
        expect(scopes).not.toContain('Mail.Read');
        expect(scopes).not.toContain('Mail.Send');
        expect(scopes).not.toContain('User.Read');
    });

    it.each([
        '/api/auth/login',
        '/api/auth/signup',
        '/api/auth/sign-in/email',
        '/api/auth/sign-up/email',
        '/api/auth/forget-password',
        '/api/auth/reset-password',
    ])('rejects removed password/signup route %s with 404 CRM_NOT_FOUND', async (pathname) => {
        const { invoke } = setupHarness();
        const response = await invoke(
            new Request(`${BASE_URL}${pathname}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: 'user@example.invalid', password: 'synthetic-password' }),
            }),
        );
        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({
            ok: false,
            error: { code: 'CRM_NOT_FOUND', message: CRM_ERRORS.CRM_NOT_FOUND.message },
        });
    });

    it('rejects non-Microsoft providers and extra payload fields with 400 CRM_VALIDATION', async () => {
        const { invoke } = setupHarness();
        const nonMs = await invoke(
            new Request(`${BASE_URL}${MICROSOFT_SIGN_IN_PATH}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-vercel-forwarded-for': '192.0.2.10',
                },
                body: JSON.stringify({ provider: 'google', callbackURL: '/dashboard' }),
            }),
        );
        expect(nonMs.status).toBe(400);
        expect(await nonMs.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });

        const extraField = await invoke(
            new Request(`${BASE_URL}${MICROSOFT_SIGN_IN_PATH}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-vercel-forwarded-for': '192.0.2.10',
                },
                body: JSON.stringify({ provider: 'microsoft', role: 'admin' }),
            }),
        );
        expect(extraField.status).toBe(400);
        expect(await extraField.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });
    });

    it('enforces 10 login attempts per 15 minutes per IP using RateLimitService and trusted Vercel proxy only', async () => {
        const counts = new Map<string, number>();
        const { invoke } = setupHarness({
            rateLimitCounter: async (_scope, keyHash) => {
                const next = (counts.get(keyHash) ?? 0) + 1;
                counts.set(keyHash, next);
                return next <= 10;
            },
        });

        for (let attempt = 1; attempt <= 10; attempt += 1) {
            const res = await startMicrosoftLogin(invoke, {
                'x-vercel-forwarded-for': '198.51.100.7',
                'x-forwarded-for': `203.0.113.${attempt}`,
            });
            expect(res.status).toBe(200);
        }

        const eleventh = await startMicrosoftLogin(invoke, {
            'x-vercel-forwarded-for': '198.51.100.7',
            'x-forwarded-for': '203.0.113.99',
        });
        expect(eleventh.status).toBe(429);
        expect(await eleventh.json()).toEqual({
            ok: false,
            error: { code: 'CRM_RATE_LIMITED', message: CRM_ERRORS.CRM_RATE_LIMITED.message },
        });

        // A different client IP on x-vercel-forwarded-for still has its own bucket.
        const otherIp = await startMicrosoftLogin(invoke, { 'x-vercel-forwarded-for': '198.51.100.8' });
        expect(otherIp.status).toBe(200);

        // With CRM_TRUSTED_PROXY=none, forged x-vercel-forwarded-for fails closed with 429.
        vi.stubEnv('CRM_TRUSTED_PROXY', 'none');
        const untrusted = await startMicrosoftLogin(invoke, { 'x-vercel-forwarded-for': '198.51.100.9' });
        expect(untrusted.status).toBe(429);
    });

    it('refuses callback when tid is missing, tid is foreign, or oid is missing (zero sessions created)', async () => {
        const validOid = '33333333-4444-4555-8666-777777777777';
        const cases = [
            {
                name: 'missing tid',
                payload: { oid: validOid, email: 'seller@example.invalid', name: 'No Tenant' },
                expectedError: 'tenant_missing',
            },
            {
                name: 'foreign tid even with matching iss',
                payload: {
                    iss: `https://login.microsoftonline.com/${TENANT_ID}/v2.0`,
                    tid: OTHER_TENANT_ID,
                    oid: validOid,
                    email: 'seller@example.invalid',
                    name: 'Foreign Tenant',
                },
                expectedError: 'tenant_mismatch',
            },
            {
                name: 'missing oid',
                payload: { tid: TENANT_ID, email: 'seller@example.invalid', name: 'No OID' },
                expectedError: 'unable_to_get_user_info',
            },
        ];

        for (const testCase of cases) {
            const { memoryDb, resolveActor, invoke } = setupHarness();
            const signIn = await startMicrosoftLogin(invoke);
            const callback = await completeCallback(invoke, signIn, testCase.payload);

            expect(callback.status, testCase.name).toBe(302);
            const location = new URL(callback.headers.get('location')!, BASE_URL);
            expect(location.pathname, testCase.name).toBe('/login');
            expect(location.searchParams.get('error'), testCase.name).toBe(testCase.expectedError);
            expect(memoryDb.session, testCase.name).toHaveLength(0);
            expect(memoryDb.user, testCase.name).toHaveLength(0);
            expect(memoryDb.account, testCase.name).toHaveLength(0);
            expect(resolveActor, testCase.name).not.toHaveBeenCalled();
            expect(
                callback.headers.getSetCookie().some((c) => c.includes('better-auth.session_token=')),
                testCase.name,
            ).toBe(false);
        }
    });

    it('refuses tenant account without active profile and redirects with profile_inactive ("procure um Admin")', async () => {
        const oid = '44444444-5555-4666-8777-888888888888';
        const { memoryDb, resolveActor, invoke } = setupHarness({
            resolveActor: async () => {
                throw new ActorUnavailableError();
            },
        });

        const signIn = await startMicrosoftLogin(invoke);
        const callback = await completeCallback(invoke, signIn, {
            tid: TENANT_ID,
            oid,
            email: 'unregistered@example.invalid',
            name: 'Unregistered Tenant User',
        });

        expect(callback.status).toBe(302);
        const location = new URL(callback.headers.get('location')!, BASE_URL);
        expect(location.pathname).toBe('/login');
        expect(location.searchParams.get('error')).toBe('profile_inactive');
        expect(getMicrosoftAuthErrorMessage(location.searchParams.get('error'))).toContain('Procure um Admin');
        expect(resolveActor).toHaveBeenCalledWith(
            {
                authUserId: expect.any(String),
                msOid: oid,
                email: 'unregistered@example.invalid',
            },
            { recordLogin: true },
        );
        expect(memoryDb.session).toHaveLength(0);
        expect(memoryDb.account).toHaveLength(0);
        expect(
            callback.headers.getSetCookie().some((c) => c.includes('better-auth.session_token=')),
        ).toBe(false);
    });

    it('links first login by case-insensitive email, ignores provider role claims, and keeps profile after email change', async () => {
        const oid = '55555555-6666-4777-8888-999999999999';
        const profileId = '66666666-7777-4888-8999-aaaaaaaaaaaa';
        const linkState: { bound: { authUserId: string; msOid: string } | null } = { bound: null };

        const { memoryDb, resolveActor, invoke } = setupHarness({
            resolveActor: async (identity) => {
                if (linkState.bound) {
                    if (linkState.bound.msOid === identity.msOid && linkState.bound.authUserId === identity.authUserId) {
                        return makeFakeActor(profileId, 'vendedor');
                    }
                    throw new ActorUnavailableError();
                }
                if (identity.email?.toLowerCase() === 'vendedor.um@example.invalid') {
                    linkState.bound = { authUserId: identity.authUserId, msOid: identity.msOid };
                    return makeFakeActor(profileId, 'vendedor');
                }
                throw new ActorUnavailableError();
            },
        });

        // First login: uppercase email + spoofed admin role in id_token.
        const firstSignIn = await startMicrosoftLogin(invoke);
        const firstCallback = await completeCallback(invoke, firstSignIn, {
            tid: TENANT_ID,
            oid,
            email: 'VENDEDOR.UM@EXAMPLE.INVALID',
            name: 'Vendedor Um',
            roles: ['admin'],
        });

        expect(firstCallback.status).toBe(302);
        expect(new URL(firstCallback.headers.get('location')!, BASE_URL).pathname).toBe('/dashboard');
        expect(linkState.bound).not.toBeNull();
        expect(linkState.bound?.msOid).toBe(oid);
        expect(memoryDb.user).toHaveLength(1);
        expect(memoryDb.account).toHaveLength(1);
        expect(memoryDb.session).toHaveLength(1);
        // Role never enters Better Auth tables.
        expect('role' in memoryDb.user[0]).toBe(false);
        expect('role' in memoryDb.session[0]).toBe(false);
        expect(
            firstCallback.headers.getSetCookie().some((c) => c.includes('better-auth.session_token=') && c.includes('HttpOnly')),
        ).toBe(true);

        const firstAuthUserId = linkState.bound!.authUserId;

        // Second login: Microsoft email changed, same oid -> still resolves same authUserId & profile.
        const secondSignIn = await startMicrosoftLogin(invoke);
        const secondCallback = await completeCallback(invoke, secondSignIn, {
            tid: TENANT_ID,
            oid,
            email: 'novo.email.vendedor@example.invalid',
            name: 'Vendedor Um',
        });

        expect(secondCallback.status).toBe(302);
        expect(new URL(secondCallback.headers.get('location')!, BASE_URL).pathname).toBe('/dashboard');
        expect(memoryDb.user).toHaveLength(1);
        expect(memoryDb.account).toHaveLength(1);
        expect(memoryDb.session).toHaveLength(2);
        expect(resolveActor).toHaveBeenLastCalledWith(
            {
                authUserId: firstAuthUserId,
                msOid: oid,
                email: 'novo.email.vendedor@example.invalid',
            },
            { recordLogin: true },
        );
    });
});
