import { permissionsForRole } from '../../../back/src/domain/permission-matrix';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionData } from '@crm/back/lib/session-options';
import { CrmApiError, CRM_ERRORS } from '@crm/back/contracts/api-rpc';

interface MockCookieEntry {
    name: string;
    value: string;
}

interface MockSessionObject extends SessionData {
    destroy: ReturnType<typeof vi.fn<() => void>>;
    save: ReturnType<typeof vi.fn<() => Promise<void>>>;
}

interface ProfileQueryResult {
    data: { organization_id?: string | null; status?: string | null } | null;
    error: { message: string } | null;
}

interface UpsertResult {
    error: { message: string } | null;
}

interface MockAdminTable {
    select: ReturnType<typeof vi.fn<() => MockAdminTable>>;
    eq: ReturnType<typeof vi.fn<() => MockAdminTable>>;
    maybeSingle: ReturnType<typeof vi.fn<() => Promise<ProfileQueryResult>>>;
    upsert: ReturnType<typeof vi.fn<(row: Record<string, unknown>) => Promise<UpsertResult>>>;
}

interface MockAdminClient {
    from: ReturnType<typeof vi.fn<(table: string) => MockAdminTable>>;
}

const mocks = vi.hoisted(() => ({
    cookieGet: vi.fn<(name: string) => MockCookieEntry | undefined>(),
    cookieSet: vi.fn<(name: string, value: string, options?: Record<string, unknown>) => void>(),
    cookieDelete: vi.fn<(name: string) => void>(),
    cookieGetAll: vi.fn<() => MockCookieEntry[]>(),
    headerGet: vi.fn<(name: string) => string | null>(),
    createAdminClient: vi.fn<() => MockAdminClient>(),
    getSession: vi.fn<() => Promise<MockSessionObject>>(),
    requireSessionContext: vi.fn<() => Promise<{ userId: string; organizationId: string }>>(),
    requirePermission: vi.fn<(permission: string) => Promise<{ userId: string; organizationId: string }>>(),
    getUserProfile: vi.fn<
        (userId: string, organizationId: string) => Promise<{ success: boolean; data?: Record<string, unknown> }>
    >(),
    handleAuthApi: vi.fn<(request: Request) => Promise<Response>>(),
    logOperationalError: vi.fn<(operation: string, error?: unknown) => void>(),
    themeUpdateUser: vi.fn<(theme: 'light' | 'dark') => Promise<{ success: boolean }>>(),
    themeUpdateOrg: vi.fn<(theme: 'light' | 'dark') => Promise<{ success: boolean }>>(),
    themeGetUser: vi.fn<() => Promise<'light' | 'dark'>>(),
    themeGetOrg: vi.fn<() => Promise<Record<string, unknown>>>(),
    goalsGetUsers: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    goalsUpdateUser: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    goalsUnused: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    dealGetPipelineData: vi.fn<(userId: string, orgId: string) => Promise<unknown>>(),
    dealUpdateStage: vi.fn<
        (userId: string, dealId: string, orgId: string, stage: string, probability?: number) => Promise<void>
    >(),
}));

vi.mock('next/headers', () => ({
    cookies: vi.fn(async () => ({
        get: mocks.cookieGet,
        set: mocks.cookieSet,
        delete: mocks.cookieDelete,
        getAll: mocks.cookieGetAll,
    })),
    headers: vi.fn(async () => ({
        get: mocks.headerGet,
    })),
}));

vi.mock('@crm/back/lib/supabase/admin', () => ({
    createAdminClient: mocks.createAdminClient,
}));

vi.mock('@crm/back/lib/session', () => ({
    getSession: mocks.getSession,
}));

vi.mock('@crm/back/lib/auth-server', () => ({
    requireSessionContext: mocks.requireSessionContext,
}));

vi.mock('@crm/back/lib/server-authorization', () => ({
    requirePermission: mocks.requirePermission,
}));

vi.mock('@crm/back/services/UserService', () => ({
    UserService: {
        getUserProfile: mocks.getUserProfile,
    },
}));

vi.mock('@crm/back/api/auth', () => ({
    handleAuthApi: mocks.handleAuthApi,
}));

vi.mock('@crm/back/lib/operational-telemetry', () => ({
    logOperationalError: mocks.logOperationalError,
}));

vi.mock('@crm/back/services/ThemeService', () => ({
    updateUserTheme: mocks.themeUpdateUser,
    updateOrgTheme: mocks.themeUpdateOrg,
    getUserTheme: mocks.themeGetUser,
    getOrganizationTheme: mocks.themeGetOrg,
}));

vi.mock('@crm/back/services/GoalsCommissionsService', () => ({
    getUsersWithGoals: mocks.goalsGetUsers,
    updateUserGoals: mocks.goalsUpdateUser,
    getCampaigns: mocks.goalsUnused,
    createCampaign: mocks.goalsUnused,
    updateCampaign: mocks.goalsUnused,
    deleteCampaign: mocks.goalsUnused,
    getScenarios: mocks.goalsUnused,
    saveScenario: mocks.goalsUnused,
    deleteScenario: mocks.goalsUnused,
    applyScenarioToGoals: mocks.goalsUnused,
    getCommissionDeals: mocks.goalsUnused,
    updateDealCommissionStatus: mocks.goalsUnused,
}));

vi.mock('@crm/back/services/DealService', () => ({
    DealService: {
        getPipelineData: mocks.dealGetPipelineData,
        updateDealStage: mocks.dealUpdateStage,
    },
}));

import { GET as authCatchAllGet, POST as authCatchAllPost } from '@/app/api/auth/[...all]/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { POST as themePost } from '@/app/api/crm/theme/route';
import { POST as goalsPost } from '@/app/api/crm/goals/route';
import { POST as pipelinePost } from '@/app/api/crm/pipeline/route';

const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';
const TEST_ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TEST_CTX = { userId: TEST_USER_ID, organizationId: TEST_ORG_ID };

function createMockSession(initial?: Partial<SessionData>): MockSessionObject {
    return {
        isLoggedIn: initial?.isLoggedIn ?? false,
        userId: initial?.userId,
        organizationId: initial?.organizationId,
        destroy: vi.fn<() => void>(),
        save: vi.fn<() => Promise<void>>(async () => undefined),
    };
}

function jsonRequest(url: string, body: unknown, method = 'POST'): Request {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (new URL(url).pathname.startsWith('/api/crm/')) headers.set('Origin', process.env.SITE_URL ?? '');
    return new Request(url, {
        method,
        headers,
        body: method === 'GET' ? undefined : JSON.stringify(body),
    });
}

describe('auth API routes', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key-value');
        mocks.cookieGetAll.mockReturnValue([]);
        mocks.headerGet.mockReturnValue(null);
        mocks.requireSessionContext.mockResolvedValue(TEST_CTX);
        mocks.requirePermission.mockResolvedValue(TEST_CTX);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    describe('/api/auth/[...all] thin adapter', () => {
        it('delegates POST /api/auth/sign-in/social to back handleAuthApi', async () => {
            mocks.handleAuthApi.mockResolvedValue(
                Response.json({ url: 'https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize' }, { status: 200 }),
            );

            const request = jsonRequest('http://localhost/api/auth/sign-in/social', {
                provider: 'microsoft',
                callbackURL: '/dashboard',
            });
            const response = await authCatchAllPost(request);

            expect(response.status).toBe(200);
            expect(mocks.handleAuthApi).toHaveBeenCalledWith(request);
            expect(await response.json()).toEqual({
                url: 'https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize',
            });
        });

        it('delegates GET /api/auth/callback/microsoft to back handleAuthApi', async () => {
            mocks.handleAuthApi.mockResolvedValue(
                new Response(null, { status: 302, headers: { Location: 'http://localhost/dashboard' } }),
            );

            const request = new Request('http://localhost/api/auth/callback/microsoft?code=abc&state=xyz', {
                method: 'GET',
            });
            const response = await authCatchAllGet(request);

            expect(response.status).toBe(302);
            expect(response.headers.get('Location')).toBe('http://localhost/dashboard');
            expect(mocks.handleAuthApi).toHaveBeenCalledWith(request);
        });
    });

    describe('POST /api/auth/logout', () => {
        it('destroys session and deletes all auth and mailbox cookies', async () => {
            const session = createMockSession({ isLoggedIn: true, userId: TEST_USER_ID });
            mocks.getSession.mockResolvedValue(session);

            const response = await logoutPost();

            expect(response.status).toBe(200);
            expect(await response.json()).toEqual({ success: true });
            expect(session.destroy).toHaveBeenCalledTimes(1);
            for (const cookieName of [
                'crm_access_token',
                'crm_provider_token',
                'crm_refresh_token',
                'crm_mail_binding',
                'crm_mail_intent',
                'crm_mail_connection',
            ]) {
                expect(mocks.cookieDelete).toHaveBeenCalledWith(cookieName);
            }
        });

        it('returns 500 and logs operational error when session teardown throws', async () => {
            mocks.getSession.mockRejectedValue(new Error('session store unavailable'));

            const response = await logoutPost();

            expect(response.status).toBe(500);
            expect(await response.json()).toEqual({ error: 'Internal Server Error' });
            expect(mocks.logOperationalError).toHaveBeenCalledWith('api.auth.logout', expect.any(Error));
        });
    });

    describe('GET /api/auth/me', () => {
        it('returns 401 when session context is unavailable', async () => {
            mocks.requireSessionContext.mockRejectedValue(new Error('Unauthorized: No active session'));

            const response = await meGet();

            expect(response.status).toBe(401);
            expect(await response.json()).toEqual({ error: 'Unauthorized' });
            expect(mocks.getUserProfile).not.toHaveBeenCalled();
        });

        it('returns 401 when profile lookup fails or returns empty data', async () => {
            mocks.getUserProfile.mockResolvedValue({ success: false });

            const response = await meGet();

            expect(response.status).toBe(401);
            expect(await response.json()).toEqual({ error: 'Unauthorized' });
        });

        it('returns 200 with authenticated userId and profile', async () => {
            const profile = {
                id: TEST_USER_ID,
                full_name: 'Ana Comercial',
                role: 'vendedor',
                organization_id: TEST_ORG_ID,
            };
            mocks.getUserProfile.mockResolvedValue({ success: true, data: profile });

            const response = await meGet();

            expect(response.status).toBe(200);
            expect(mocks.getUserProfile).toHaveBeenCalledWith(TEST_USER_ID, TEST_ORG_ID);
            expect(await response.json()).toEqual({
                isLoggedIn: true,
                userId: TEST_USER_ID,
                profile,
                permissions: permissionsForRole('vendedor'),
            });
        });
    });
});

describe('CRM domain RPC routes', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv('SITE_URL', 'http://localhost');
        mocks.cookieGetAll.mockReturnValue([]);
        mocks.headerGet.mockReturnValue(null);
        mocks.requireSessionContext.mockResolvedValue(TEST_CTX);
        mocks.requirePermission.mockResolvedValue(TEST_CTX);
    });
    afterEach(() => vi.unstubAllEnvs());

    describe('/api/crm/theme', () => {
        it('executes valid RPC op and returns no-store response', async () => {
            mocks.themeUpdateUser.mockResolvedValue({ success: true });

            const response = await themePost(
                jsonRequest('http://localhost/api/crm/theme', {
                    op: 'updateUserTheme',
                    args: ['dark'],
                }),
            );

            expect(response.status).toBe(200);
            expect(response.headers.get('Cache-Control')).toBe('private, no-store');
            expect(mocks.themeUpdateUser).toHaveBeenCalledWith('dark');
            expect(await response.json()).toEqual({ ok: true, data: { success: true } });
        });

        it('returns 404 for unknown RPC operation', async () => {
            const response = await themePost(
                jsonRequest('http://localhost/api/crm/theme', { op: 'dropDatabase', args: [] }),
            );

            expect(response.status).toBe(404);
            expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_NOT_FOUND', message: CRM_ERRORS.CRM_NOT_FOUND.message } });
        });

        it('returns 405 on non-POST HTTP method', async () => {
            const response = await themePost(new Request('http://localhost/api/crm/theme', { method: 'GET' }));

            expect(response.status).toBe(405);
            expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_METHOD_NOT_ALLOWED', message: CRM_ERRORS.CRM_METHOD_NOT_ALLOWED.message } });
        });

        it('maps Unauthorized errors to HTTP 401', async () => {
            mocks.themeUpdateOrg.mockRejectedValue(new CrmApiError('CRM_UNAUTHENTICATED', 'Unauthorized: No active session'));

            const response = await themePost(
                jsonRequest('http://localhost/api/crm/theme', { op: 'updateOrgTheme', args: ['light'] }),
            );

            expect(response.status).toBe(401);
            expect(await response.json()).toEqual({
                ok: false,
                error: { code: 'CRM_UNAUTHENTICATED', message: 'Unauthorized: No active session' },
            });
        });
    });

    describe('/api/crm/goals', () => {
        it('executes valid RPC op and returns result payload', async () => {
            const usersWithGoals = [{ id: TEST_USER_ID, name: 'Carlos', monthly_goal: 50000 }];
            mocks.goalsGetUsers.mockResolvedValue(usersWithGoals);

            const response = await goalsPost(
                jsonRequest('http://localhost/api/crm/goals', { op: 'getUsersWithGoals', args: [] }),
            );

            expect(response.status).toBe(200);
            expect(await response.json()).toEqual({ ok: true, data: usersWithGoals });
        });

        it('returns 404 on unknown op, 405 on wrong method, and 401 when unauthenticated', async () => {
            const unknownRes = await goalsPost(
                jsonRequest('http://localhost/api/crm/goals', { op: 'invalidGoalOp' }),
            );
            expect(unknownRes.status).toBe(404);

            const methodRes = await goalsPost(new Request('http://localhost/api/crm/goals', { method: 'PUT' }));
            expect(methodRes.status).toBe(405);

            mocks.goalsUpdateUser.mockRejectedValueOnce(new CrmApiError('CRM_UNAUTHENTICATED', 'Não autenticado'));
            const unauthRes = await goalsPost(
                jsonRequest('http://localhost/api/crm/goals', {
                    op: 'updateUserGoals',
                    args: [TEST_USER_ID, { monthly_goal: 10000 }],
                }),
            );
            expect(unauthRes.status).toBe(401);
        });
    });

    describe('/api/crm/pipeline', () => {
        it('executes getPipelineData with authenticated session context', async () => {
            const pipelineData = { deals: [{ id: 'deal-1', title: 'Storage Refresh' }], stages: [] };
            mocks.dealGetPipelineData.mockResolvedValue(pipelineData);

            const response = await pipelinePost(
                jsonRequest('http://localhost/api/crm/pipeline', { op: 'getPipelineData', args: [] }),
            );

            expect(response.status).toBe(200);
            expect(mocks.requireSessionContext).toHaveBeenCalledTimes(1);
            expect(mocks.dealGetPipelineData).toHaveBeenCalledWith(TEST_USER_ID, TEST_ORG_ID);
            expect(await response.json()).toEqual({ ok: true, data: pipelineData });
        });

        it('enforces deals:edit permission on updateDealStage and normalizes void result to null', async () => {
            mocks.dealUpdateStage.mockResolvedValue(undefined);

            const response = await pipelinePost(
                jsonRequest('http://localhost/api/crm/pipeline', {
                    op: 'updateDealStage',
                    args: ['deal-1', 'negotiation', 75],
                }),
            );

            expect(response.status).toBe(200);
            expect(mocks.requirePermission).toHaveBeenCalledWith('deals:edit');
            expect(mocks.dealUpdateStage).toHaveBeenCalledWith(
                TEST_USER_ID,
                'deal-1',
                TEST_ORG_ID,
                'negotiation',
                75,
            );
            expect(await response.json()).toEqual({ ok: true, data: null });
        });

        it('returns 404 on unknown op, 405 on GET, 401 when unauthenticated, and 403 when lacking permission', async () => {
            const unknownRes = await pipelinePost(
                jsonRequest('http://localhost/api/crm/pipeline', { op: 'doesNotExist' }),
            );
            expect(unknownRes.status).toBe(404);

            const methodRes = await pipelinePost(
                new Request('http://localhost/api/crm/pipeline', { method: 'GET' }),
            );
            expect(methodRes.status).toBe(405);

            mocks.requireSessionContext.mockRejectedValueOnce(new CrmApiError('CRM_UNAUTHENTICATED', 'Unauthorized: No active session'));
            const unauthRes = await pipelinePost(
                jsonRequest('http://localhost/api/crm/pipeline', { op: 'getPipelineData' }),
            );
            expect(unauthRes.status).toBe(401);

            mocks.requirePermission.mockRejectedValueOnce(
                new CrmApiError('CRM_FORBIDDEN', 'Forbidden: server-side permission required'),
            );
            const forbiddenRes = await pipelinePost(
                jsonRequest('http://localhost/api/crm/pipeline', {
                    op: 'updateDealStage',
                    args: ['deal-1', 'won'],
                }),
            );
            expect(forbiddenRes.status).toBe(403);
        });
    });
});
