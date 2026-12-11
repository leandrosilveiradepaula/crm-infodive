import { randomUUID } from 'node:crypto';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAuthApi, handleLogoutApi } from '../src/api/auth';
import { createSessionApiHandler } from '../src/api/session';
import {
    BETTER_AUTH_SESSION_COOKIE_NAMES,
    LEGACY_AUTH_AND_MAIL_COOKIE_NAMES,
    MICROSOFT_CALLBACK_PATH,
    MICROSOFT_SIGN_IN_PATH,
    microsoftSocialSignInSchema,
} from '../src/contracts/auth';
import { ActorUnavailableError, type Actor, type ActorIdentity } from '../src/db/actor';
import { buildMicrosoftLogoutUrl } from '../src/domain/microsoft-identity';
import { permissionsForRole } from '../src/domain/permission-matrix';
import {
    clampSessionExpiresAt,
    evaluateSessionLifecycle,
    SESSION_ABSOLUTE_MAX_MS,
    SESSION_IDLE_TIMEOUT_MS,
} from '../src/domain/session-policy';
import { createRequestActorResolver } from '../src/lib/request-actor';
import { runWithRequestContext, type BackendRequestContext } from '../src/lib/request-context';
import { createMicrosoftAuth, getMicrosoftLogoutUrl } from '../src/services/AuthService';

const TENANT_ID = '11111111-2222-4333-8444-555555555555';
const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BASE_URL = 'https://crm.example.invalid';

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

function parseCookies(cookieHeader: string): Array<{ name: string; value: string }> {
    return cookieHeader
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
            const idx = part.indexOf('=');
            return idx === -1
                ? { name: part, value: '' }
                : { name: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() };
        });
}

function createFakeRequestContext(cookieHeader: string): {
    ctx: BackendRequestContext;
    deletedCookies: string[];
} {
    const entries = parseCookies(cookieHeader);
    const deletedCookies: string[] = [];
    const ctx: BackendRequestContext = {
        getCookie(name: string) {
            return entries.find((item) => item.name === name)?.value;
        },
        getAllCookies() {
            return entries;
        },
        setCookie() {
            // No-op in request actor tests.
        },
        deleteCookie(name: string) {
            deletedCookies.push(name);
        },
        getHeader(name: string) {
            if (name.toLowerCase() === 'cookie') {
                return cookieHeader || undefined;
            }
            return undefined;
        },
    };
    return { ctx, deletedCookies };
}

function makeFakeActor(profileId: string, role: 'admin' | 'vendedor' | 'operacoes'): Actor {
    return Object.freeze({
        userId: profileId,
        organizationId: ORG_ID,
        role,
    }) as Actor;
}

describe('session lifecycle policy and logout URL (pure domain, Story 4.2)', () => {
    it('enforces exact 8-hour idle timeout and 7-day absolute maximum boundaries', () => {
        const createdAt = new Date('2026-12-09T12:00:00.000Z');
        const initialExpiresAt = new Date(createdAt.getTime() + SESSION_IDLE_TIMEOUT_MS);

        expect(
            evaluateSessionLifecycle({
                createdAt,
                expiresAt: initialExpiresAt,
                now: new Date(createdAt.getTime() + SESSION_IDLE_TIMEOUT_MS - 1_000),
            }),
        ).toEqual({ valid: true, effectiveExpiresAt: initialExpiresAt });

        expect(
            evaluateSessionLifecycle({
                createdAt,
                expiresAt: initialExpiresAt,
                now: new Date(createdAt.getTime() + SESSION_IDLE_TIMEOUT_MS),
            }),
        ).toEqual({ valid: false, reason: 'idle_expired' });

        const absoluteCeiling = new Date(createdAt.getTime() + SESSION_ABSOLUTE_MAX_MS);
        const stretchedExpiresAt = new Date(createdAt.getTime() + SESSION_ABSOLUTE_MAX_MS + 3_600_000);
        expect(
            evaluateSessionLifecycle({
                createdAt,
                expiresAt: stretchedExpiresAt,
                now: new Date(createdAt.getTime() + SESSION_ABSOLUTE_MAX_MS - 1_000),
            }),
        ).toEqual({ valid: true, effectiveExpiresAt: absoluteCeiling });

        expect(
            evaluateSessionLifecycle({
                createdAt,
                expiresAt: stretchedExpiresAt,
                now: new Date(createdAt.getTime() + SESSION_ABSOLUTE_MAX_MS),
            }),
        ).toEqual({ valid: false, reason: 'absolute_expired' });
    });

    it('clamps sliding session expiration to the 7-day absolute ceiling', () => {
        const createdAt = new Date('2026-12-09T12:00:00.000Z');
        const ceiling = new Date(createdAt.getTime() + SESSION_ABSOLUTE_MAX_MS);

        const withinCeiling = new Date(createdAt.getTime() + 2 * 86_400_000);
        expect(
            clampSessionExpiresAt({ createdAt, candidateExpiresAt: withinCeiling }).getTime(),
        ).toBe(withinCeiling.getTime());

        const beyondCeiling = new Date(createdAt.getTime() + SESSION_ABSOLUTE_MAX_MS + 7_200_000);
        expect(
            clampSessionExpiresAt({ createdAt, candidateExpiresAt: beyondCeiling }).getTime(),
        ).toBe(ceiling.getTime());
    });

    it('builds the Microsoft logout URL pinned to the configured tenant GUID', () => {
        const url = buildMicrosoftLogoutUrl(TENANT_ID.toUpperCase(), `${BASE_URL}/login`);
        const parsed = new URL(url);
        expect(parsed.origin).toBe('https://login.microsoftonline.com');
        expect(parsed.pathname).toBe(`/${TENANT_ID}/oauth2/v2.0/logout`);
        expect(parsed.searchParams.get('post_logout_redirect_uri')).toBe(`${BASE_URL}/login`);
        expect(getMicrosoftLogoutUrl(VALID_AUTH_ENV)).toBe(url);

        expect(() => buildMicrosoftLogoutUrl('common', `${BASE_URL}/login`)).toThrow();
    });
});

describe('safeRelativePathSchema backslash hardening (Story 4.1 review fix)', () => {
    it.each([
        '/\\evil.example',
        '/dashboard\\..\\admin',
        '\\\\evil.example',
        '//evil.example',
        'https://evil.example/dashboard',
        'javascript:alert(1)',
    ])('rejects unsafe redirect path %s', (candidate) => {
        const parsed = microsoftSocialSignInSchema.safeParse({
            provider: 'microsoft',
            callbackURL: candidate,
        });
        expect(parsed.success).toBe(false);
    });

    it.each(['/dashboard', '/login', '/vendas?status=ativo'])('accepts safe relative path %s', (candidate) => {
        const parsed = microsoftSocialSignInSchema.safeParse({
            provider: 'microsoft',
            callbackURL: candidate,
        });
        expect(parsed.success).toBe(true);
    });
});

describe('Better Auth session security, controlled clock, archival revocation, and logout (Story 4.2)', () => {
    const originalFetch = globalThis.fetch;

    interface MemorySessionRow {
        id: string;
        token: string;
        userId: string;
        createdAt: Date | string;
        expiresAt: Date | string;
    }

    interface MemoryAccountRow {
        id: string;
        userId: string;
        providerId: string;
        accountId: string;
    }

    function createSessionHarness(options: {
        role?: 'admin' | 'vendedor' | 'operacoes';
        status?: 'active' | 'archived';
    } = {}) {
        const profileId = randomUUID();
        const oid = randomUUID();
        const email = 'vendedor.sessao@example.invalid';
        const state = {
            role: options.role ?? ('vendedor' as 'admin' | 'vendedor' | 'operacoes'),
            status: options.status ?? ('active' as 'active' | 'archived'),
        };

        const dbStore: Record<string, Array<Record<string, unknown>>> = {
            user: [],
            session: [],
            account: [],
            verification: [],
        };

        const resolveActor = vi.fn(async (identity: ActorIdentity): Promise<Actor> => {
            if (state.status !== 'active') {
                throw new ActorUnavailableError();
            }
            if (identity.msOid.toLowerCase() !== oid.toLowerCase()) {
                throw new ActorUnavailableError();
            }
            return makeFakeActor(profileId, state.role);
        });

        const auth = createMicrosoftAuth({
            env: VALID_AUTH_ENV,
            database: memoryAdapter(dbStore),
            resolveActor,
        });

        const deleteSessionByToken = vi.fn(async (token: string) => {
            dbStore.session = dbStore.session.filter((row) => row.token !== token);
        });

        const deleteSessionsByUserId = vi.fn(async (authUserId: string) => {
            dbStore.session = dbStore.session.filter((row) => row.userId !== authUserId);
        });

        const findMicrosoftOid = vi.fn(async (authUserId: string) => {
            const account = (dbStore.account as unknown as MemoryAccountRow[]).find(
                (row) => row.userId === authUserId && row.providerId === 'microsoft',
            );
            return account?.accountId ?? null;
        });

        const requireActor = createRequestActorResolver({
            getAuth: () => auth,
            findMicrosoftOid,
            resolveActor,
            deleteSessionByToken,
            deleteSessionsByUserId,
        });

        async function signInAndGetSessionCookie(): Promise<{
            cookieHeader: string;
            setCookies: string[];
        }> {
            const start = await handleAuthApi(
                new Request(`${BASE_URL}${MICROSOFT_SIGN_IN_PATH}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Origin: BASE_URL },
                    body: JSON.stringify({
                        provider: 'microsoft',
                        callbackURL: '/dashboard',
                        errorCallbackURL: '/login',
                        disableRedirect: true,
                    }),
                }),
                { getAuth: () => auth, enforceRateLimit: async () => undefined },
            );
            expect(start.status).toBe(200);
            const { url } = (await start.json()) as { url: string };
            const oauthState = new URL(url).searchParams.get('state');
            expect(oauthState).toBeTruthy();

            const idToken = createSyntheticIdToken({
                tid: TENANT_ID,
                oid,
                email,
                name: 'Vendedor Sessão',
                roles: ['admin'],
            });
            globalThis.fetch = vi.fn(async () =>
                Response.json({
                    token_type: 'Bearer',
                    scope: 'openid profile email',
                    expires_in: 3600,
                    access_token: 'synthetic-access-token',
                    id_token: idToken,
                }),
            ) as unknown as typeof fetch;

            const callbackUrl = new URL(`${BASE_URL}${MICROSOFT_CALLBACK_PATH}`);
            callbackUrl.searchParams.set('code', 'synthetic-code');
            callbackUrl.searchParams.set('state', oauthState!);

            const callback = await handleAuthApi(
                new Request(callbackUrl.toString(), {
                    method: 'GET',
                    headers: { Cookie: buildCookieHeader(start) },
                }),
                { getAuth: () => auth, enforceRateLimit: async () => undefined },
            );
            expect(callback.status).toBe(302);
            const setCookies = callback.headers.getSetCookie();
            return { cookieHeader: buildCookieHeader(callback), setCookies };
        }

        return {
            profileId,
            oid,
            email,
            state,
            dbStore,
            auth,
            resolveActor,
            deleteSessionByToken,
            deleteSessionsByUserId,
            requireActor,
            signInAndGetSessionCookie,
        };
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-09T12:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
        globalThis.fetch = originalFetch;
    });

    it('issues HttpOnly, Secure, SameSite=Lax cookies without legacy token cookies and resolves live role', async () => {
        const harness = createSessionHarness({ role: 'vendedor' });
        const { cookieHeader, setCookies } = await harness.signInAndGetSessionCookie();

        const sessionSetCookie = setCookies.find((header) =>
            header.startsWith('__Secure-better-auth.session_token='),
        );
        expect(sessionSetCookie).toBeDefined();
        expect(sessionSetCookie).toMatch(/HttpOnly/i);
        expect(sessionSetCookie).toMatch(/Secure/i);
        expect(sessionSetCookie).toMatch(/SameSite=Lax/i);
        expect(cookieHeader).not.toContain('crm_access_token');
        expect(cookieHeader).not.toContain('crm_iron_session');

        // Live Actor resolves role from DB on every request, never cached in cookie.
        const handleMe = createSessionApiHandler({
            requestActor: harness.requireActor,
            loadProfile: async (actor) => ({
                id: actor.userId,
                organization_id: actor.organizationId,
                name: 'Vendedor Sessão',
                email: harness.email,
                role: actor.role,
                status: harness.state.status,
                ms_oid: harness.oid,
                auth_user_id: 'auth-u1',
                phone: null,
                theme_preference: null,
                last_login_at: new Date(),
                created_at: new Date('2026-12-01T00:00:00.000Z'),
                updated_at: new Date('2026-12-09T12:00:00.000Z'),
            }),
        });

        const firstMe = await runWithRequestContext(
            createFakeRequestContext(cookieHeader).ctx,
            () => handleMe(),
        );
        expect(firstMe.status).toBe(200);
        expect(firstMe.headers.get('cache-control')).toBe('private, no-store');
        expect(harness.resolveActor).toHaveBeenLastCalledWith(
            { authUserId: expect.any(String), msOid: harness.oid, email: null },
            { recordLogin: false },
        );
        const firstBody = (await firstMe.json()) as {
            profile: { role: string };
            permissions: string[];
        };
        expect(firstBody.profile.role).toBe('vendedor');
        expect(firstBody.permissions).toEqual(permissionsForRole('vendedor'));

        // Promote user in DB without issuing a new cookie -> next request reflects admin immediately.
        harness.state.role = 'admin';
        const secondMe = await runWithRequestContext(
            createFakeRequestContext(cookieHeader).ctx,
            () => handleMe(),
        );
        expect(secondMe.status).toBe(200);
        const secondBody = (await secondMe.json()) as {
            profile: { role: string };
            permissions: string[];
        };
        expect(secondBody.profile.role).toBe('admin');
        expect(secondBody.permissions).toEqual(permissionsForRole('admin'));
    });

    it('rejects legacy crm_iron_session and crm_access_token cookies', async () => {
        const harness = createSessionHarness();
        const { ctx } = createFakeRequestContext('crm_iron_session=forged; crm_access_token=jwt.payload.sig');

        await expect(
            runWithRequestContext(ctx, () => harness.requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
    });

    it('expires an idle session after 8 hours using a controlled clock', async () => {
        const harness = createSessionHarness();
        const { cookieHeader } = await harness.signInAndGetSessionCookie();

        // Still valid at 7h 59m without any prior request.
        vi.advanceTimersByTime(SESSION_IDLE_TIMEOUT_MS - 60_000);
        const validCtx = createFakeRequestContext(cookieHeader);
        const actorBeforeExpiry = await runWithRequestContext(validCtx.ctx, () =>
            harness.requireActor(),
        );
        expect(actorBeforeExpiry.userId).toBe(harness.profileId);

        // Now stay idle for 8h 00m 01s after the last active request.
        vi.advanceTimersByTime(SESSION_IDLE_TIMEOUT_MS + 1_000);
        const expiredCtx = createFakeRequestContext(cookieHeader);
        await expect(
            runWithRequestContext(expiredCtx.ctx, () => harness.requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
        expect(expiredCtx.deletedCookies).toEqual(
            expect.arrayContaining([...BETTER_AUTH_SESSION_COOKIE_NAMES]),
        );
    });

    it('expires an active session after 7 days absolute lifetime even with regular requests every 4 hours', async () => {
        const harness = createSessionHarness();
        const { cookieHeader } = await harness.signInAndGetSessionCookie();

        const fourHoursMs = 4 * 60 * 60 * 1000;
        // Activity every 4 hours across 6 days and 20 hours (41 hops = 164h < 168h).
        for (let hop = 1; hop <= 41; hop += 1) {
            vi.advanceTimersByTime(fourHoursMs);
            const activeCtx = createFakeRequestContext(cookieHeader);
            const actor = await runWithRequestContext(activeCtx.ctx, () => harness.requireActor());
            expect(actor.userId).toBe(harness.profileId);
        }

        // Advance 4 hours + 1 second -> total elapsed = 7 days + 1 second.
        vi.advanceTimersByTime(fourHoursMs + 1_000);
        const expiredCtx = createFakeRequestContext(cookieHeader);
        await expect(
            runWithRequestContext(expiredCtx.ctx, () => harness.requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
        expect(harness.dbStore.session).toHaveLength(0);
        expect(expiredCtx.deletedCookies).toEqual(
            expect.arrayContaining([...BETTER_AUTH_SESSION_COOKIE_NAMES]),
        );
    });

    it('revokes all open sessions on the very next request after a user is archived', async () => {
        const harness = createSessionHarness();
        const sessionOne = await harness.signInAndGetSessionCookie();
        const sessionTwo = await harness.signInAndGetSessionCookie();
        expect(harness.dbStore.session).toHaveLength(2);

        // Archive profile in DB.
        harness.state.status = 'archived';

        // Next request on session 1 fails immediately and revokes BOTH sessions in auth.session.
        const archivedCtx = createFakeRequestContext(sessionOne.cookieHeader);
        await expect(
            runWithRequestContext(archivedCtx.ctx, () => harness.requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });

        expect(harness.deleteSessionsByUserId).toHaveBeenCalledTimes(1);
        expect(harness.dbStore.session).toHaveLength(0);
        expect(archivedCtx.deletedCookies).toEqual(
            expect.arrayContaining([...BETTER_AUTH_SESSION_COOKIE_NAMES]),
        );

        // Session 2 is also dead even if the profile is reactivated later without logging in again.
        harness.state.status = 'active';
        const secondCtx = createFakeRequestContext(sessionTwo.cookieHeader);
        await expect(
            runWithRequestContext(secondCtx.ctx, () => harness.requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
    });

    it('deletes the Better Auth session on logout, clears cookies, enforces Origin, and redirects to tenant Microsoft logout', async () => {
        const harness = createSessionHarness();
        const { cookieHeader } = await harness.signInAndGetSessionCookie();
        expect((harness.dbStore.session as unknown as MemorySessionRow[]).length).toBe(1);

        // Non-POST is rejected.
        const wrongMethod = await handleLogoutApi(
            new Request(`${BASE_URL}/api/auth/logout`, { method: 'GET' }),
            { getAuth: () => harness.auth, getLogoutUrl: () => getMicrosoftLogoutUrl(VALID_AUTH_ENV) },
        );
        expect(wrongMethod.status).toBe(405);

        // Cross-origin POST is rejected with 403 CRM_FORBIDDEN_ORIGIN and leaves session intact.
        const crossOrigin = await handleLogoutApi(
            new Request(`${BASE_URL}/api/auth/logout`, {
                method: 'POST',
                headers: {
                    Origin: 'https://evil.example.invalid',
                    Cookie: cookieHeader,
                },
            }),
            { getAuth: () => harness.auth, getLogoutUrl: () => getMicrosoftLogoutUrl(VALID_AUTH_ENV) },
        );
        expect(crossOrigin.status).toBe(403);
        expect(harness.dbStore.session).toHaveLength(1);

        // Valid same-origin logout destroys session and returns Microsoft tenant logout URL.
        const logoutResponse = await handleLogoutApi(
            new Request(`${BASE_URL}/api/auth/logout`, {
                method: 'POST',
                headers: {
                    Origin: BASE_URL,
                    Cookie: cookieHeader,
                },
            }),
            { getAuth: () => harness.auth, getLogoutUrl: () => getMicrosoftLogoutUrl(VALID_AUTH_ENV) },
        );
        expect(logoutResponse.status).toBe(200);
        expect(logoutResponse.headers.get('cache-control')).toBe('private, no-store');

        const body = (await logoutResponse.json()) as {
            ok: boolean;
            success: boolean;
            redirectTo: string;
        };
        expect(body).toEqual({
            ok: true,
            success: true,
            redirectTo: buildMicrosoftLogoutUrl(TENANT_ID, `${BASE_URL}/login`),
        });

        const clearedHeaders = logoutResponse.headers.getSetCookie();
        for (const cookieName of [
            ...BETTER_AUTH_SESSION_COOKIE_NAMES,
            ...LEGACY_AUTH_AND_MAIL_COOKIE_NAMES,
        ]) {
            const match = clearedHeaders.find((header) => header.startsWith(`${cookieName}=`));
            expect(match, `missing clear Set-Cookie for ${cookieName}`).toBeDefined();
            expect(match).toMatch(/HttpOnly/i);
            expect(match).toMatch(/SameSite=Lax/i);
            expect(match).toMatch(/Max-Age=0/i);
        }

        // Session row is gone from store and old cookie can no longer authenticate.
        expect(harness.dbStore.session).toHaveLength(0);
        const reuseCtx = createFakeRequestContext(cookieHeader);
        await expect(
            runWithRequestContext(reuseCtx.ctx, () => harness.requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
    });
});
