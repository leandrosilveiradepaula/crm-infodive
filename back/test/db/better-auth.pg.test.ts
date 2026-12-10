import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAuthApi, handleLogoutApi } from '../../src/api/auth';
import { createSessionApiHandler } from '../../src/api/session';
import { CRM_ERRORS } from '../../src/contracts/api-rpc';
import { MICROSOFT_CALLBACK_PATH, MICROSOFT_SIGN_IN_PATH } from '../../src/contracts/auth';
import { createActorDatabase } from '../../src/db/actor';
import { buildMicrosoftLogoutUrl } from '../../src/domain/microsoft-identity';
import { permissionsForRole } from '../../src/domain/permission-matrix';
import { SESSION_IDLE_TIMEOUT_MS } from '../../src/domain/session-policy';
import { createRequestActorResolver } from '../../src/lib/request-actor';
import { runWithRequestContext, type BackendRequestContext } from '../../src/lib/request-context';
import { findProfileById } from '../../src/repositories/profiles-repository';
import { createMicrosoftAuth, getMicrosoftLogoutUrl } from '../../src/services/AuthService';
import { enforceLoginRateLimit } from '../../src/services/RateLimitService';
import { pgDsn, useFoundationDatabase } from './pg-harness';
import { assertDatabaseSchemaCompliance } from './schema-guards';

const TENANT_ID = '11111111-2222-4333-8444-555555555555';
const OTHER_TENANT_ID = '99999999-8888-4777-8666-555555555555';
const BASE_URL = 'https://crm.example.invalid';
const REQUEST_HASH_SECRET = 'synthetic-request-hash-secret-for-pg-tests-32-chars';

const AUTH_ENV: Record<string, string> = {
    BETTER_AUTH_SECRET: 'synthetic-better-auth-secret-for-pg-tests-32-chars',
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

function createRequestContextFromCookies(cookieHeader: string): BackendRequestContext {
    const entries = cookieHeader
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
            const idx = part.indexOf('=');
            return idx === -1
                ? { name: part, value: '' }
                : { name: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() };
        });

    return {
        getCookie(name: string) {
            return entries.find((entry) => entry.name === name)?.value;
        },
        getAllCookies() {
            return entries;
        },
        setCookie() {
            // No-op in request-actor integration tests.
        },
        deleteCookie() {
            // No-op in request-actor integration tests.
        },
        getHeader(name: string) {
            if (name.toLowerCase() === 'cookie') {
                return cookieHeader || undefined;
            }
            return undefined;
        },
    };
}

describe.skipIf(!pgDsn)('Better Auth Microsoft login and auth schema (PostgreSQL 18.7, Story 4.1)', () => {
    const database = useFoundationDatabase();
    const originalFetch = globalThis.fetch;
    const orgId = randomUUID();
    let ops: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let auth: ReturnType<typeof createMicrosoftAuth>;

    function invoke(request: Request) {
        return handleAuthApi(request, {
            getAuth: () => auth,
            enforceRateLimit: (req) => enforceLoginRateLimit(req, app.consumeRateLimit),
        });
    }

    async function runOAuthCallback(idTokenPayload: Record<string, unknown>, ip: string) {
        const signIn = await invoke(
            new Request(`${BASE_URL}${MICROSOFT_SIGN_IN_PATH}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Origin: BASE_URL,
                    'x-vercel-forwarded-for': ip,
                },
                body: JSON.stringify({
                    provider: 'microsoft',
                    callbackURL: '/dashboard',
                    errorCallbackURL: '/login',
                    disableRedirect: true,
                }),
            }),
        );
        expect(signIn.status).toBe(200);
        const { url } = (await signIn.json()) as { url: string };
        const state = new URL(url).searchParams.get('state');
        expect(state).toBeTruthy();

        const idToken = createSyntheticIdToken(idTokenPayload);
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
        callbackUrl.searchParams.set('state', state!);

        return invoke(
            new Request(callbackUrl.toString(), {
                method: 'GET',
                headers: { Cookie: buildCookieHeader(signIn) },
            }),
        );
    }

    beforeAll(async () => {
        ops = database.rolePool('crm_ops');
        await ops.query(
            `INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Synthetic Infodive', $2)`,
            [orgId, `infodive-${orgId.slice(0, 8)}`],
        );
        app = createActorDatabase({
            env: { DATABASE_URL: database.roleDsn('crm_app') },
            maxConnections: 4,
        });
        database.onCleanup(app.close);
        auth = createMicrosoftAuth({
            env: AUTH_ENV,
            database: app.betterAuthAdapter,
            resolveActor: app.resolveActor,
        });
    });

    beforeEach(() => {
        vi.stubEnv('CRM_REQUEST_HASH_SECRET', REQUEST_HASH_SECRET);
        vi.stubEnv('CRM_TRUSTED_PROXY', 'vercel');
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        vi.unstubAllEnvs();
    });

    it('passes Story 3.6 schema guards and enforces FORCE RLS, ownership, and least-privilege grants on auth.*', async () => {
        const migrator = database.rolePool('crm_migrator', 1);
        const appPool = database.rolePool('crm_app', 1);
        const publicPool = database.rolePool('crm_public', 1);
        const backupPool = database.rolePool('crm_backup', 1);

        try {
            await expect(assertDatabaseSchemaCompliance(migrator)).resolves.toBeUndefined();

            const authTables = await migrator.query<{
                relname: string;
                owner: string;
                relrowsecurity: boolean;
                relforcerowsecurity: boolean;
            }>(`
                SELECT c.relname, pg_get_userbyid(c.relowner) AS owner,
                       c.relrowsecurity, c.relforcerowsecurity
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'auth' AND c.relkind = 'r'
                ORDER BY c.relname
            `);
            expect(authTables.rows).toEqual([
                { relname: 'account', owner: 'crm_migrator', relrowsecurity: true, relforcerowsecurity: true },
                { relname: 'session', owner: 'crm_migrator', relrowsecurity: true, relforcerowsecurity: true },
                { relname: 'user', owner: 'crm_migrator', relrowsecurity: true, relforcerowsecurity: true },
                { relname: 'verification', owner: 'crm_migrator', relrowsecurity: true, relforcerowsecurity: true },
            ]);

            // No actor-context triggers and no role/organization_id columns exist in auth.*.
            const authTriggers = await migrator.query(`
                SELECT tgname FROM pg_trigger t
                JOIN pg_class c ON c.oid = t.tgrelid
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'auth' AND NOT t.tgisinternal
            `);
            expect(authTriggers.rows).toEqual([]);

            const forbiddenColumns = await migrator.query(`
                SELECT table_name, column_name
                FROM information_schema.columns
                WHERE table_schema = 'auth'
                  AND column_name IN ('role', 'roles', 'organization_id', 'permissions')
            `);
            expect(forbiddenColumns.rows).toEqual([]);

            // crm_public has zero access to auth.*; crm_backup has read-only access; crm_app cannot TRUNCATE.
            await expect(publicPool.query('SELECT id FROM auth."user"')).rejects.toMatchObject({ code: '42501' });
            await expect(backupPool.query('SELECT id FROM auth."user"')).resolves.toBeDefined();
            await expect(backupPool.query('DELETE FROM auth."user"')).rejects.toMatchObject({ code: '42501' });
            await expect(appPool.query('TRUNCATE auth."user" CASCADE')).rejects.toMatchObject({ code: '42501' });
        } finally {
            await Promise.all([migrator.end(), appPool.end(), publicPool.end(), backupPool.end()]);
        }
    });

    it('links first login via resolve_actor (case-insensitive email), preserves profile after email change, and reads role only from profiles.role', async () => {
        const sellerId = randomUUID();
        const adminId = randomUUID();
        const sellerOid = randomUUID();
        const sellerEmail = `vendedor-${sellerId.slice(0, 8)}@example.invalid`;
        const adminEmail = `admin-${adminId.slice(0, 8)}@example.invalid`;

        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role, status)
             VALUES ($1, $2, 'Vendedor Sintético', $3, 'vendedor', 'active'),
                    ($4, $2, 'Admin Sintético', $5, 'admin', 'active')`,
            [sellerId, orgId, sellerEmail, adminId, adminEmail],
        );

        // First login with uppercase email and spoofed admin claim in id_token.
        const firstCallback = await runOAuthCallback(
            {
                tid: TENANT_ID.toUpperCase(),
                oid: sellerOid.toUpperCase(),
                email: sellerEmail.toUpperCase(),
                name: 'Vendedor Sintético',
                roles: ['admin'],
            },
            '192.0.2.41',
        );
        expect(firstCallback.status).toBe(302);
        expect(new URL(firstCallback.headers.get('location')!, BASE_URL).pathname).toBe('/dashboard');

        const linkedProfile = await ops.query<{
            id: string;
            role: string;
            ms_oid: string;
            auth_user_id: string;
            last_login_at: Date | null;
        }>(`SELECT id, role, ms_oid, auth_user_id, last_login_at FROM public.profiles WHERE id = $1`, [sellerId]);
        expect(linkedProfile.rows).toHaveLength(1);
        expect(linkedProfile.rows[0].role).toBe('vendedor');
        expect(linkedProfile.rows[0].ms_oid).toBe(sellerOid);
        expect(linkedProfile.rows[0].auth_user_id).toBeTruthy();
        expect(linkedProfile.rows[0].last_login_at).toBeInstanceOf(Date);
        const boundAuthUserId = linkedProfile.rows[0].auth_user_id;

        // First-link audit event recorded by public.resolve_actor (Story 3.4).
        const auditRows = await ops.query<{ action: string; entity: string; entity_id: string }>(
            `SELECT action, entity, entity_id FROM public.audit_events
             WHERE entity = 'profiles' AND action = 'profile.identity_linked' AND entity_id = $1`,
            [sellerId],
        );
        expect(auditRows.rows).toEqual([
            { action: 'profile.identity_linked', entity: 'profiles', entity_id: sellerId },
        ]);

        // Backdate last_login_at via crm_ops to prove a confirmed returning login updates it,
        // while a refused login (foreign tid) leaves it untouched.
        const backdated = new Date(Date.now() - 3_600_000);
        await ops.query(`UPDATE public.profiles SET last_login_at = $1 WHERE id = $2`, [backdated, sellerId]);

        const refusedForeignTid = await runOAuthCallback(
            {
                tid: OTHER_TENANT_ID,
                oid: sellerOid,
                email: sellerEmail,
                name: 'Vendedor Sintético',
            },
            '192.0.2.46',
        );
        expect(refusedForeignTid.status).toBe(302);
        expect(new URL(refusedForeignTid.headers.get('location')!, BASE_URL).searchParams.get('error')).toBe('tenant_mismatch');

        const afterRefused = await ops.query<{ last_login_at: Date }>(
            `SELECT last_login_at FROM public.profiles WHERE id = $1`,
            [sellerId],
        );
        expect(afterRefused.rows[0].last_login_at.getTime()).toBe(backdated.getTime());

        // Subsequent login: Microsoft email changed to another profile's email -> still resolves seller by oid
        // and updates last_login_at!
        const secondCallback = await runOAuthCallback(
            {
                tid: TENANT_ID,
                oid: sellerOid,
                email: adminEmail,
                name: 'Vendedor Sintético',
            },
            '192.0.2.42',
        );
        expect(secondCallback.status).toBe(302);
        expect(new URL(secondCallback.headers.get('location')!, BASE_URL).pathname).toBe('/dashboard');

        const afterSecondLogin = await ops.query<{ last_login_at: Date }>(
            `SELECT last_login_at FROM public.profiles WHERE id = $1`,
            [sellerId],
        );
        expect(afterSecondLogin.rows[0].last_login_at.getTime()).toBeGreaterThan(backdated.getTime());

        // Confirm admin profile was NEVER linked and still has NULL last_login_at.
        const adminProfile = await ops.query<{
            ms_oid: string | null;
            auth_user_id: string | null;
            last_login_at: Date | null;
        }>(
            `SELECT ms_oid, auth_user_id, last_login_at FROM public.profiles WHERE id = $1`,
            [adminId],
        );
        expect(adminProfile.rows).toEqual([{ ms_oid: null, auth_user_id: null, last_login_at: null }]);

        const actorAfterChange = await app.resolveActor({
            authUserId: boundAuthUserId,
            msOid: sellerOid,
            email: null,
        });
        expect(actorAfterChange).toMatchObject({
            userId: sellerId,
            organizationId: orgId,
            role: 'vendedor',
        });

        // Story 4.5 reads profiles.last_login_at via crm_app, while crm_app cannot forge it directly.
        const visibleLastLogin = await app.withActor(actorAfterChange, async (tx) => {
            const row = await tx.query.profiles.findFirst({
                columns: { last_login_at: true },
                where: (profile, { eq }) => eq(profile.id, sellerId),
            });
            return row?.last_login_at ?? null;
        });
        expect(visibleLastLogin).toBeInstanceOf(Date);

        const appPool = database.rolePool('crm_app', 1);
        try {
            await expect(
                appPool.query(`UPDATE public.profiles SET last_login_at = now() WHERE id = $1`, [sellerId]),
            ).rejects.toMatchObject({ code: '42501' });
        } finally {
            await appPool.end();
        }
    });

    it('rolls back auth.user and creates no session when tenant account has no active profile or is archived', async () => {
        const archivedId = randomUUID();
        const archivedEmail = `archived-${archivedId.slice(0, 8)}@example.invalid`;
        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role, status)
             VALUES ($1, $2, 'Perfil Arquivado', $3, 'vendedor', 'archived')`,
            [archivedId, orgId, archivedEmail],
        );

        const beforeCounts = await ops.query<{ users: string; accounts: string; sessions: string }>(`
            SELECT
                (SELECT count(*) FROM auth."user")::text AS users,
                (SELECT count(*) FROM auth.account)::text AS accounts,
                (SELECT count(*) FROM auth.session)::text AS sessions
        `);

        // 1. Account in Infodive tenant without any profile in public.profiles.
        const unregistered = await runOAuthCallback(
            {
                tid: TENANT_ID,
                oid: randomUUID(),
                email: `no-profile-${randomUUID().slice(0, 8)}@example.invalid`,
                name: 'Sem Perfil',
            },
            '192.0.2.43',
        );
        expect(unregistered.status).toBe(302);
        expect(new URL(unregistered.headers.get('location')!, BASE_URL).searchParams.get('error')).toBe('profile_inactive');

        // 2. Account in Infodive tenant matching an archived profile.
        const archived = await runOAuthCallback(
            {
                tid: TENANT_ID,
                oid: randomUUID(),
                email: archivedEmail,
                name: 'Perfil Arquivado',
            },
            '192.0.2.44',
        );
        expect(archived.status).toBe(302);
        expect(new URL(archived.headers.get('location')!, BASE_URL).searchParams.get('error')).toBe('profile_inactive');

        // 3. Account from a foreign tenant.
        const foreign = await runOAuthCallback(
            {
                tid: OTHER_TENANT_ID,
                oid: randomUUID(),
                email: archivedEmail,
                name: 'Outro Tenant',
            },
            '192.0.2.45',
        );
        expect(foreign.status).toBe(302);
        expect(new URL(foreign.headers.get('location')!, BASE_URL).searchParams.get('error')).toBe('tenant_mismatch');

        const afterCounts = await ops.query<{ users: string; accounts: string; sessions: string }>(`
            SELECT
                (SELECT count(*) FROM auth."user")::text AS users,
                (SELECT count(*) FROM auth.account)::text AS accounts,
                (SELECT count(*) FROM auth.session)::text AS sessions
        `);
        expect(afterCounts.rows).toEqual(beforeCounts.rows);

        // Archived profile must never receive a last_login_at timestamp on refused login.
        const archivedProfile = await ops.query<{ last_login_at: Date | null }>(
            `SELECT last_login_at FROM public.profiles WHERE id = $1`,
            [archivedId],
        );
        expect(archivedProfile.rows).toEqual([{ last_login_at: null }]);
    });

    it('enforces the real Postgres rate_limit_counters cap of 10 login attempts per 15 minutes per IP', async () => {
        const ip = '198.51.100.77';
        for (let attempt = 1; attempt <= 10; attempt += 1) {
            const response = await invoke(
                new Request(`${BASE_URL}${MICROSOFT_SIGN_IN_PATH}`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Origin: BASE_URL,
                        'x-vercel-forwarded-for': ip,
                    },
                    body: JSON.stringify({ provider: 'microsoft', disableRedirect: true }),
                }),
            );
            expect(response.status, `attempt ${attempt}`).toBe(200);
        }

        const blocked = await invoke(
            new Request(`${BASE_URL}${MICROSOFT_SIGN_IN_PATH}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Origin: BASE_URL,
                    'x-vercel-forwarded-for': ip,
                },
                body: JSON.stringify({ provider: 'microsoft', disableRedirect: true }),
            }),
        );
        expect(blocked.status).toBe(429);
        expect(await blocked.json()).toEqual({
            ok: false,
            error: { code: 'CRM_RATE_LIMITED', message: CRM_ERRORS.CRM_RATE_LIMITED.message },
        });
    });

    it('resolves live Actor, /api/auth/me permissions, and reflects role changes on the next request (Story 4.2)', async () => {
        const profileId = randomUUID();
        const oid = randomUUID();
        const email = `live-role-${profileId.slice(0, 8)}@example.invalid`;
        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role, status)
             VALUES ($1, $2, 'Live Role User', $3, 'vendedor', 'active')`,
            [profileId, orgId, email],
        );

        const callback = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'Live Role User' },
            '192.0.2.81',
        );
        expect(callback.status).toBe(302);
        const cookieHeader = buildCookieHeader(callback);

        const requireActor = createRequestActorResolver({
            getAuth: () => auth,
            findMicrosoftOid: app.findMicrosoftOidByAuthUserId,
            resolveActor: app.resolveActor,
            deleteSessionByToken: app.deleteAuthSessionByToken,
            deleteSessionsByUserId: app.deleteAuthSessionsByUserId,
        });
        const handleMe = createSessionApiHandler({
            requestActor: requireActor,
            loadProfile: (actor) => app.withActor(actor, (tx) => findProfileById(tx, actor.userId)),
        });

        const initialMe = await runWithRequestContext(
            createRequestContextFromCookies(cookieHeader),
            () => handleMe(),
        );
        expect(initialMe.status).toBe(200);
        const initialBody = (await initialMe.json()) as {
            isLoggedIn: boolean;
            userId: string;
            profile: { role: string };
            permissions: string[];
        };
        expect(initialBody.isLoggedIn).toBe(true);
        expect(initialBody.userId).toBe(profileId);
        expect(initialBody.profile.role).toBe('vendedor');
        expect(initialBody.permissions).toEqual(permissionsForRole('vendedor'));

        // Promote profile in PostgreSQL without touching cookies -> next request reads live role.
        await ops.query(`UPDATE public.profiles SET role = 'admin' WHERE id = $1`, [profileId]);

        const promotedMe = await runWithRequestContext(
            createRequestContextFromCookies(cookieHeader),
            () => handleMe(),
        );
        expect(promotedMe.status).toBe(200);
        const promotedBody = (await promotedMe.json()) as {
            profile: { role: string };
            permissions: string[];
        };
        expect(promotedBody.profile.role).toBe('admin');
        expect(promotedBody.permissions).toEqual(permissionsForRole('admin'));
    });

    it('enforces 8h idle and 7d absolute expiration in PostgreSQL and deletes expired auth.session rows (Story 4.2)', async () => {
        const profileId = randomUUID();
        const oid = randomUUID();
        const email = `ttl-${profileId.slice(0, 8)}@example.invalid`;
        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role, status)
             VALUES ($1, $2, 'TTL User', $3, 'vendedor', 'active')`,
            [profileId, orgId, email],
        );

        const firstCallback = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'TTL User' },
            '192.0.2.82',
        );
        expect(firstCallback.status).toBe(302);
        const firstCookie = buildCookieHeader(firstCallback);

        const linked = await ops.query<{ auth_user_id: string }>(
            `SELECT auth_user_id FROM public.profiles WHERE id = $1`,
            [profileId],
        );
        const authUserId = linked.rows[0].auth_user_id;

        // 1. Controlled clock past 8h idle timeout rejects and removes the session row in auth.session.
        const idleExpiredResolver = createRequestActorResolver({
            getAuth: () => auth,
            findMicrosoftOid: app.findMicrosoftOidByAuthUserId,
            resolveActor: app.resolveActor,
            deleteSessionByToken: app.deleteAuthSessionByToken,
            deleteSessionsByUserId: app.deleteAuthSessionsByUserId,
            now: () => new Date(Date.now() + SESSION_IDLE_TIMEOUT_MS + 1_000),
        });
        await expect(
            runWithRequestContext(createRequestContextFromCookies(firstCookie), () =>
                idleExpiredResolver(),
            ),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });

        const afterIdle = await ops.query<{ total: string }>(
            `SELECT count(*)::text AS total FROM auth.session WHERE user_id = $1`,
            [authUserId],
        );
        expect(afterIdle.rows[0].total).toBe('0');

        // 2. Fresh session whose created_at is > 7 days ago (even with a non-expired sliding expires_at)
        //    is rejected for exceeding the 7-day absolute cap and deleted from auth.session.
        const secondCallback = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'TTL User' },
            '192.0.2.83',
        );
        expect(secondCallback.status).toBe(302);
        const secondCookie = buildCookieHeader(secondCallback);

        await ops.query(
            `UPDATE auth.session
             SET created_at = now() - interval '7 days' - interval '1 minute',
                 expires_at = now() + interval '4 hours'
             WHERE user_id = $1`,
            [authUserId],
        );

        const liveResolver = createRequestActorResolver({
            getAuth: () => auth,
            findMicrosoftOid: app.findMicrosoftOidByAuthUserId,
            resolveActor: app.resolveActor,
            deleteSessionByToken: app.deleteAuthSessionByToken,
            deleteSessionsByUserId: app.deleteAuthSessionsByUserId,
        });
        await expect(
            runWithRequestContext(createRequestContextFromCookies(secondCookie), () =>
                liveResolver(),
            ),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });

        const afterAbsolute = await ops.query<{ total: string }>(
            `SELECT count(*)::text AS total FROM auth.session WHERE user_id = $1`,
            [authUserId],
        );
        expect(afterAbsolute.rows[0].total).toBe('0');
    });

    it('deletes the auth.session row on logout and returns the tenant Microsoft logout URL (Story 4.2)', async () => {
        const profileId = randomUUID();
        const oid = randomUUID();
        const email = `logout-${profileId.slice(0, 8)}@example.invalid`;
        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role, status)
             VALUES ($1, $2, 'Logout User', $3, 'vendedor', 'active')`,
            [profileId, orgId, email],
        );

        const callback = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'Logout User' },
            '192.0.2.84',
        );
        expect(callback.status).toBe(302);
        const cookieHeader = buildCookieHeader(callback);

        const linked = await ops.query<{ auth_user_id: string }>(
            `SELECT auth_user_id FROM public.profiles WHERE id = $1`,
            [profileId],
        );
        const authUserId = linked.rows[0].auth_user_id;

        const beforeLogout = await ops.query<{ total: string }>(
            `SELECT count(*)::text AS total FROM auth.session WHERE user_id = $1`,
            [authUserId],
        );
        expect(beforeLogout.rows[0].total).toBe('1');

        const logoutResponse = await handleLogoutApi(
            new Request(`${BASE_URL}/api/auth/logout`, {
                method: 'POST',
                headers: { Origin: BASE_URL, Cookie: cookieHeader },
            }),
            { getAuth: () => auth, getLogoutUrl: () => getMicrosoftLogoutUrl(AUTH_ENV) },
        );
        expect(logoutResponse.status).toBe(200);
        expect(await logoutResponse.json()).toEqual({
            ok: true,
            success: true,
            redirectTo: buildMicrosoftLogoutUrl(TENANT_ID, `${BASE_URL}/login`),
        });

        const afterLogout = await ops.query<{ total: string }>(
            `SELECT count(*)::text AS total FROM auth.session WHERE user_id = $1`,
            [authUserId],
        );
        expect(afterLogout.rows[0].total).toBe('0');

        const requireActor = createRequestActorResolver({
            getAuth: () => auth,
            findMicrosoftOid: app.findMicrosoftOidByAuthUserId,
            resolveActor: app.resolveActor,
            deleteSessionByToken: app.deleteAuthSessionByToken,
            deleteSessionsByUserId: app.deleteAuthSessionsByUserId,
        });
        await expect(
            runWithRequestContext(createRequestContextFromCookies(cookieHeader), () =>
                requireActor(),
            ),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
    });

    it('revokes all open PostgreSQL auth.session rows on the next request after archiving a profile (Story 4.2)', async () => {
        const profileId = randomUUID();
        const oid = randomUUID();
        const email = `archive-revoke-${profileId.slice(0, 8)}@example.invalid`;
        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role, status)
             VALUES ($1, $2, 'Archive Revoke User', $3, 'vendedor', 'active')`,
            [profileId, orgId, email],
        );

        const sessionOne = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'Archive Revoke User' },
            '192.0.2.85',
        );
        const sessionTwo = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'Archive Revoke User' },
            '192.0.2.86',
        );
        expect(sessionOne.status).toBe(302);
        expect(sessionTwo.status).toBe(302);
        const cookieOne = buildCookieHeader(sessionOne);
        const cookieTwo = buildCookieHeader(sessionTwo);

        const linked = await ops.query<{ auth_user_id: string }>(
            `SELECT auth_user_id FROM public.profiles WHERE id = $1`,
            [profileId],
        );
        const authUserId = linked.rows[0].auth_user_id;

        const beforeArchive = await ops.query<{ total: string }>(
            `SELECT count(*)::text AS total FROM auth.session WHERE user_id = $1`,
            [authUserId],
        );
        expect(beforeArchive.rows[0].total).toBe('2');

        // Archive profile in PostgreSQL.
        await ops.query(`UPDATE public.profiles SET status = 'archived' WHERE id = $1`, [profileId]);

        const requireActor = createRequestActorResolver({
            getAuth: () => auth,
            findMicrosoftOid: app.findMicrosoftOidByAuthUserId,
            resolveActor: app.resolveActor,
            deleteSessionByToken: app.deleteAuthSessionByToken,
            deleteSessionsByUserId: app.deleteAuthSessionsByUserId,
        });

        // Next request on session 1 is immediately rejected and deletes ALL open sessions for the user.
        await expect(
            runWithRequestContext(createRequestContextFromCookies(cookieOne), () => requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });

        const afterArchive = await ops.query<{ total: string }>(
            `SELECT count(*)::text AS total FROM auth.session WHERE user_id = $1`,
            [authUserId],
        );
        expect(afterArchive.rows[0].total).toBe('0');

        // Even if reactivated later, previously revoked session 2 cannot be reused.
        await ops.query(`UPDATE public.profiles SET status = 'active' WHERE id = $1`, [profileId]);
        await expect(
            runWithRequestContext(createRequestContextFromCookies(cookieTwo), () => requireActor()),
        ).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
    });

    it('keeps last_login_at unchanged and lock-free across requests, updating it only on confirmed logins (Story 4.2, migration 0009)', async () => {
        const profileId = randomUUID();
        const oid = randomUUID();
        const email = `last-login-split-${profileId.slice(0, 8)}@example.invalid`;
        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role, status)
             VALUES ($1, $2, 'Last Login Split User', $3, 'vendedor', 'active')`,
            [profileId, orgId, email],
        );

        // 1. Initial login links profile and records last_login_at.
        const firstLogin = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'Last Login Split User' },
            '192.0.2.87',
        );
        expect(firstLogin.status).toBe(302);
        const cookieHeader = buildCookieHeader(firstLogin);

        const afterFirstLogin = await ops.query<{ last_login_at: Date | null }>(
            `SELECT last_login_at FROM public.profiles WHERE id = $1`,
            [profileId],
        );
        expect(afterFirstLogin.rows[0].last_login_at).toBeInstanceOf(Date);

        // Backdate last_login_at so any unintended UPDATE during requests is unmistakably detected.
        const backdated = new Date(Date.now() - 3_600_000);
        await ops.query(`UPDATE public.profiles SET last_login_at = $1 WHERE id = $2`, [
            backdated,
            profileId,
        ]);

        const requireActor = createRequestActorResolver({
            getAuth: () => auth,
            findMicrosoftOid: app.findMicrosoftOidByAuthUserId,
            resolveActor: app.resolveActor,
            deleteSessionByToken: app.deleteAuthSessionByToken,
            deleteSessionsByUserId: app.deleteAuthSessionsByUserId,
        });
        const handleMe = createSessionApiHandler({
            requestActor: requireActor,
            loadProfile: (actor) => app.withActor(actor, (tx) => findProfileById(tx, actor.userId)),
        });

        // 2. Two authenticated requests after login must NOT change last_login_at.
        const firstRequest = await runWithRequestContext(
            createRequestContextFromCookies(cookieHeader),
            () => handleMe(),
        );
        expect(firstRequest.status).toBe(200);

        const secondRequest = await runWithRequestContext(
            createRequestContextFromCookies(cookieHeader),
            () => handleMe(),
        );
        expect(secondRequest.status).toBe(200);

        const afterRequests = await ops.query<{ last_login_at: Date }>(
            `SELECT last_login_at FROM public.profiles WHERE id = $1`,
            [profileId],
        );
        expect(afterRequests.rows[0].last_login_at.getTime()).toBe(backdated.getTime());

        // 3. Per-request resolution (p_record_login = false) must NOT take a FOR UPDATE lock:
        //    even while another transaction holds FOR UPDATE on this profile row, requireActor succeeds without blocking.
        const lockClient = await ops.connect();
        try {
            await lockClient.query('BEGIN');
            await lockClient.query(`SELECT id FROM public.profiles WHERE id = $1 FOR UPDATE`, [
                profileId,
            ]);

            const actorWhileLocked = await Promise.race([
                runWithRequestContext(createRequestContextFromCookies(cookieHeader), () =>
                    requireActor(),
                ),
                new Promise<never>((_, reject) => {
                    setTimeout(() => reject(new Error('requireActor blocked on FOR UPDATE lock')), 2_000);
                }),
            ]);
            expect(actorWhileLocked.userId).toBe(profileId);
        } finally {
            await lockClient.query('ROLLBACK').catch(() => undefined);
            lockClient.release();
        }

        // 4. A new confirmed Microsoft login DOES update last_login_at.
        const secondLogin = await runOAuthCallback(
            { tid: TENANT_ID, oid, email, name: 'Last Login Split User' },
            '192.0.2.88',
        );
        expect(secondLogin.status).toBe(302);

        const afterSecondLogin = await ops.query<{ last_login_at: Date }>(
            `SELECT last_login_at FROM public.profiles WHERE id = $1`,
            [profileId],
        );
        expect(afterSecondLogin.rows[0].last_login_at.getTime()).toBeGreaterThan(backdated.getTime());
    });
});
