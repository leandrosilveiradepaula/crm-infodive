import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionData } from '@crm/back/lib/session-options';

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

interface AuthSignInResult {
    data: {
        user: { id: string; email?: string } | null;
        session: { access_token: string } | null;
    };
    error: { message: string } | null;
}

interface AuthSignUpResult {
    data: {
        user: { id: string } | null;
    };
    error: { message: string } | null;
}

const mocks = vi.hoisted(() => ({
    cookieGet: vi.fn<(name: string) => MockCookieEntry | undefined>(),
    cookieSet: vi.fn<(name: string, value: string, options?: Record<string, unknown>) => void>(),
    cookieDelete: vi.fn<(name: string) => void>(),
    cookieGetAll: vi.fn<() => MockCookieEntry[]>(),
    headerGet: vi.fn<(name: string) => string | null>(),
    signInWithPassword: vi.fn<(creds: { email: string; password: string }) => Promise<AuthSignInResult>>(),
    signUp: vi.fn<(payload: Record<string, unknown>) => Promise<AuthSignUpResult>>(),
    createAdminClient: vi.fn<() => MockAdminClient>(),
    getSession: vi.fn<() => Promise<MockSessionObject>>(),
    requireSessionContext: vi.fn<() => Promise<{ userId: string; organizationId: string }>>(),
    requirePermission: vi.fn<(permission: string) => Promise<{ userId: string; organizationId: string }>>(),
    getUserProfile: vi.fn<
        (userId: string, organizationId: string) => Promise<{ success: boolean; data?: Record<string, unknown> }>
    >(),
    validateInvitation: vi.fn<
        (token: string) => Promise<{
            success: boolean;
            data?: { email: string; role: string; organization_id: string };
            error?: string;
        }>
    >(),
    acceptInvitation: vi.fn<(token: string) => Promise<{ success: boolean }>>(),
    logOperationalError: vi.fn<(operation: string, error?: unknown) => void>(),
    themeUpdateUser: vi.fn<(theme: 'light' | 'dark') => Promise<{ success: boolean }>>(),
    themeUpdateOrg: vi.fn<(theme: 'light' | 'dark') => Promise<{ success: boolean }>>(),
    themeGetUser: vi.fn<() => Promise<'light' | 'dark'>>(),
    themeGetOrg: vi.fn<() => Promise<Record<string, unknown>>>(),
    serviceDeskWorkspace: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    serviceDeskListTickets: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    serviceDeskCreateTicket: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    serviceDeskUnused: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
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

vi.mock('@supabase/supabase-js', () => ({
    createClient: vi.fn(() => ({
        auth: {
            signInWithPassword: mocks.signInWithPassword,
            signUp: mocks.signUp,
        },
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
        validateInvitation: mocks.validateInvitation,
        acceptInvitation: mocks.acceptInvitation,
    },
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

vi.mock('@crm/back/services/ServiceDeskService', () => ({
    getServiceDeskWorkspace: mocks.serviceDeskWorkspace,
    getServiceDeskAccountContext: mocks.serviceDeskUnused,
    getServiceDeskTicketDetail: mocks.serviceDeskUnused,
    acknowledgeServiceDeskEscalation: mocks.serviceDeskUnused,
    assignServiceDeskTicket: mocks.serviceDeskUnused,
    listServiceDeskTickets: mocks.serviceDeskListTickets,
    listServiceDeskAccounts: mocks.serviceDeskUnused,
    listServiceDeskContracts: mocks.serviceDeskUnused,
    createServiceDeskTicket: mocks.serviceDeskCreateTicket,
    transitionServiceDeskTicket: mocks.serviceDeskUnused,
    addServiceDeskComment: mocks.serviceDeskUnused,
    recordServiceDeskTime: mocks.serviceDeskUnused,
    listServiceDeskKnowledge: mocks.serviceDeskUnused,
    createServiceDeskKnowledge: mocks.serviceDeskUnused,
    updateServiceDeskKnowledge: mocks.serviceDeskUnused,
    transitionServiceDeskKnowledge: mocks.serviceDeskUnused,
    linkServiceDeskKnowledge: mocks.serviceDeskUnused,
    listServiceDeskAttachments: mocks.serviceDeskUnused,
    requestServiceDeskAttachmentUpload: mocks.serviceDeskUnused,
    completeServiceDeskAttachmentUpload: mocks.serviceDeskUnused,
    getServiceDeskAttachmentUrl: mocks.serviceDeskUnused,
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

import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as signupPost } from '@/app/api/auth/signup/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { POST as themePost } from '@/app/api/crm/theme/route';
import { POST as serviceDeskPost } from '@/app/api/crm/service-desk/route';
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

function createProfileAdminClient(options: {
    profileResult?: ProfileQueryResult;
    upsertResult?: UpsertResult;
}): { client: MockAdminClient; table: MockAdminTable } {
    const table = {} as MockAdminTable;
    table.select = vi.fn(() => table);
    table.eq = vi.fn(() => table);
    table.maybeSingle = vi.fn(
        async () => options.profileResult ?? { data: { organization_id: TEST_ORG_ID, status: 'active' }, error: null },
    );
    table.upsert = vi.fn(async () => options.upsertResult ?? { error: null });
    const client: MockAdminClient = {
        from: vi.fn(() => table),
    };
    mocks.createAdminClient.mockReturnValue(client);
    return { client, table };
}

function jsonRequest(url: string, body: unknown, method = 'POST'): Request {
    return new Request(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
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

    describe('POST /api/auth/login', () => {
        it('returns 405 on wrong HTTP method', async () => {
            const response = await loginPost(new Request('http://localhost/api/auth/login', { method: 'GET' }));

            expect(response.status).toBe(405);
            expect(response.headers.get('Cache-Control')).toBe('private, no-store');
            expect(await response.json()).toEqual({ ok: false, error: 'Method not allowed' });
        });

        it('returns 400 on malformed JSON payload', async () => {
            const request = new Request('http://localhost/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{invalid-json',
            });

            const response = await loginPost(request);

            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ ok: false, error: 'Payload inválido.' });
        });

        it('returns 401 when email or password is missing', async () => {
            const response = await loginPost(
                jsonRequest('http://localhost/api/auth/login', { email: '   ', password: '' }),
            );

            expect(response.status).toBe(401);
            expect(await response.json()).toEqual({ ok: false, error: 'Email ou senha incorretos.' });
            expect(mocks.signInWithPassword).not.toHaveBeenCalled();
        });

        it('returns 401 with email confirmation guidance when Supabase reports unconfirmed email', async () => {
            mocks.signInWithPassword.mockResolvedValue({
                data: { user: null, session: null },
                error: { message: 'Email not confirmed' },
            });

            const response = await loginPost(
                jsonRequest('http://localhost/api/auth/login', {
                    email: 'seller@infodive.com.br',
                    password: 'secret-password',
                }),
            );

            expect(response.status).toBe(401);
            expect(await response.json()).toEqual({
                ok: false,
                error: 'Por favor, confirme seu email antes de fazer login. Verifique sua caixa de entrada.',
            });
        });

        it('returns 401 and skips session creation when user profile is inactive or lacks a valid organization', async () => {
            mocks.signInWithPassword.mockResolvedValue({
                data: {
                    user: { id: TEST_USER_ID },
                    session: { access_token: 'jwt-access-token' },
                },
                error: null,
            });
            createProfileAdminClient({
                profileResult: { data: { organization_id: TEST_ORG_ID, status: 'inactive' }, error: null },
            });

            const response = await loginPost(
                jsonRequest('http://localhost/api/auth/login', {
                    email: 'revoked@infodive.com.br',
                    password: 'secret-password',
                }),
            );

            expect(response.status).toBe(401);
            expect(await response.json()).toEqual({
                ok: false,
                error: 'Conta sem organização ativa. Entre em contato com o administrador.',
            });
            expect(mocks.getSession).not.toHaveBeenCalled();
        });

        it('authenticates active profile, rotates iron session, clears stale mail cookies, and sets httpOnly access cookie', async () => {
            mocks.signInWithPassword.mockResolvedValue({
                data: {
                    user: { id: TEST_USER_ID, email: 'user@infodive.com.br' },
                    session: { access_token: 'fresh-supabase-jwt' },
                },
                error: null,
            });
            createProfileAdminClient({
                profileResult: { data: { organization_id: TEST_ORG_ID, status: 'active' }, error: null },
            });
            const oldSession = createMockSession({ isLoggedIn: true, userId: 'old-user' });
            const newSession = createMockSession();
            mocks.getSession.mockResolvedValueOnce(oldSession).mockResolvedValueOnce(newSession);

            const response = await loginPost(
                jsonRequest('http://localhost/api/auth/login', {
                    email: 'user@infodive.com.br',
                    password: 'valid-password',
                }),
            );

            expect(response.status).toBe(200);
            expect(response.headers.get('Cache-Control')).toBe('private, no-store');
            expect(await response.json()).toEqual({ ok: true, redirectTo: '/dashboard' });

            expect(oldSession.destroy).toHaveBeenCalledTimes(1);
            expect(newSession.userId).toBe(TEST_USER_ID);
            expect(newSession.organizationId).toBe(TEST_ORG_ID);
            expect(newSession.isLoggedIn).toBe(true);
            expect(newSession.save).toHaveBeenCalledTimes(1);

            for (const staleCookie of [
                'crm_provider_token',
                'crm_refresh_token',
                'crm_mail_binding',
                'crm_mail_intent',
            ]) {
                expect(mocks.cookieDelete).toHaveBeenCalledWith(staleCookie);
            }
            expect(mocks.cookieSet).toHaveBeenCalledWith(
                'crm_access_token',
                'fresh-supabase-jwt',
                expect.objectContaining({
                    httpOnly: true,
                    sameSite: 'lax',
                    maxAge: 60 * 60 * 24 * 7,
                }),
            );
        });

        it('returns 500 and logs operational error when an unexpected failure occurs', async () => {
            mocks.signInWithPassword.mockRejectedValue(new Error('supabase outage'));

            const response = await loginPost(
                jsonRequest('http://localhost/api/auth/login', {
                    email: 'user@infodive.com.br',
                    password: 'valid-password',
                }),
            );

            expect(response.status).toBe(500);
            expect(await response.json()).toEqual({
                ok: false,
                error: 'Erro interno ao processar a autenticação.',
            });
            expect(mocks.logOperationalError).toHaveBeenCalledWith('api.auth.login', expect.any(Error));
        });
    });

    describe('POST /api/auth/signup', () => {
        it('returns 400 when invite_token is missing', async () => {
            const response = await signupPost(
                jsonRequest('http://localhost/api/auth/signup', {
                    name: 'New User',
                    password: 'strong-password',
                }),
            );

            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({
                ok: false,
                error: 'Este sistema é exclusivo para convidados. Utilize um link de convite válido.',
            });
            expect(mocks.validateInvitation).not.toHaveBeenCalled();
        });

        it('returns 400 when invite validation fails', async () => {
            mocks.validateInvitation.mockResolvedValue({
                success: false,
                error: 'Convite expirado.',
            });

            const response = await signupPost(
                jsonRequest('http://localhost/api/auth/signup', {
                    invite_token: 'expired-token',
                    name: 'New User',
                    password: 'strong-password',
                }),
            );

            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ ok: false, error: 'Convite expirado.' });
            expect(mocks.signUp).not.toHaveBeenCalled();
        });

        it('returns 400 when Supabase signUp fails', async () => {
            mocks.validateInvitation.mockResolvedValue({
                success: true,
                data: {
                    email: 'invited@infodive.com.br',
                    role: 'vendedor',
                    organization_id: TEST_ORG_ID,
                },
            });
            mocks.signUp.mockResolvedValue({
                data: { user: null },
                error: { message: 'User already registered' },
            });

            const response = await signupPost(
                jsonRequest('http://localhost/api/auth/signup', {
                    invite_token: 'valid-invite-token',
                    name: 'Invited User',
                    password: 'strong-password',
                }),
            );

            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({
                ok: false,
                error: 'Não foi possível concluir a autenticação.',
            });
        });

        it('creates user, upserts server-owned profile, and accepts invitation on valid signup', async () => {
            mocks.validateInvitation.mockResolvedValue({
                success: true,
                data: {
                    email: 'invited@infodive.com.br',
                    role: 'vendedor',
                    organization_id: TEST_ORG_ID,
                },
            });
            mocks.signUp.mockResolvedValue({
                data: { user: { id: TEST_USER_ID } },
                error: null,
            });
            const { client, table } = createProfileAdminClient({ upsertResult: { error: null } });
            mocks.acceptInvitation.mockResolvedValue({ success: true });

            const response = await signupPost(
                jsonRequest('http://localhost/api/auth/signup', {
                    invite_token: 'valid-invite-token',
                    name: 'Invited Seller',
                    password: 'strong-password',
                }),
            );

            expect(response.status).toBe(200);
            expect(await response.json()).toEqual({
                ok: true,
                success: 'Conta criada! Verifique seu email ou faça login.',
            });
            expect(mocks.signUp).toHaveBeenCalledWith({
                email: 'invited@infodive.com.br',
                password: 'strong-password',
                options: { data: { full_name: 'Invited Seller' } },
            });
            expect(client.from).toHaveBeenCalledWith('profiles');
            expect(table.upsert).toHaveBeenCalledWith(
                expect.objectContaining({
                    id: TEST_USER_ID,
                    full_name: 'Invited Seller',
                    role: 'vendedor',
                    organization_id: TEST_ORG_ID,
                    status: 'active',
                }),
            );
            expect(mocks.acceptInvitation).toHaveBeenCalledWith('valid-invite-token');
        });

        it('does not mark invitation accepted when profile upsert fails', async () => {
            mocks.validateInvitation.mockResolvedValue({
                success: true,
                data: {
                    email: 'invited@infodive.com.br',
                    role: 'vendedor',
                    organization_id: TEST_ORG_ID,
                },
            });
            mocks.signUp.mockResolvedValue({
                data: { user: { id: TEST_USER_ID } },
                error: null,
            });
            createProfileAdminClient({ upsertResult: { error: { message: 'constraint error' } } });

            const response = await signupPost(
                jsonRequest('http://localhost/api/auth/signup', {
                    invite_token: 'valid-invite-token',
                    name: 'Invited Seller',
                    password: 'strong-password',
                }),
            );

            expect(response.status).toBe(200);
            expect(mocks.acceptInvitation).not.toHaveBeenCalled();
            expect(mocks.logOperationalError).toHaveBeenCalledWith(
                'actions.login.signup_profile',
                { message: 'constraint error' },
            );
        });

        it('returns 500 when an unexpected error is thrown during signup', async () => {
            mocks.validateInvitation.mockRejectedValue(new Error('db unreachable'));

            const response = await signupPost(
                jsonRequest('http://localhost/api/auth/signup', {
                    invite_token: 'valid-invite-token',
                    name: 'Invited Seller',
                    password: 'strong-password',
                }),
            );

            expect(response.status).toBe(500);
            expect(await response.json()).toEqual({
                ok: false,
                error: 'Não foi possível concluir a autenticação.',
            });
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
                role: 'gerente',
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
            });
        });
    });
});

describe('CRM domain RPC routes', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.cookieGetAll.mockReturnValue([]);
        mocks.headerGet.mockReturnValue(null);
        mocks.requireSessionContext.mockResolvedValue(TEST_CTX);
        mocks.requirePermission.mockResolvedValue(TEST_CTX);
    });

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
            expect(await response.json()).toEqual({ ok: false, error: 'Operação não suportada.' });
        });

        it('returns 405 on non-POST HTTP method', async () => {
            const response = await themePost(new Request('http://localhost/api/crm/theme', { method: 'GET' }));

            expect(response.status).toBe(405);
            expect(await response.json()).toEqual({ ok: false, error: 'Method not allowed' });
        });

        it('maps Unauthorized errors to HTTP 401', async () => {
            mocks.themeUpdateOrg.mockRejectedValue(new Error('Unauthorized: No active session'));

            const response = await themePost(
                jsonRequest('http://localhost/api/crm/theme', { op: 'updateOrgTheme', args: ['light'] }),
            );

            expect(response.status).toBe(401);
            expect(await response.json()).toEqual({
                ok: false,
                error: 'Unauthorized: No active session',
            });
        });
    });

    describe('/api/crm/service-desk', () => {
        it('executes valid RPC op with arguments', async () => {
            const tickets = [{ id: 'ticket-1', subject: 'VPN offline' }];
            mocks.serviceDeskListTickets.mockResolvedValue(tickets);

            const response = await serviceDeskPost(
                jsonRequest('http://localhost/api/crm/service-desk', {
                    op: 'listServiceDeskTickets',
                    args: [{ status: 'open' }],
                }),
            );

            expect(response.status).toBe(200);
            expect(mocks.serviceDeskListTickets).toHaveBeenCalledWith({ status: 'open' });
            expect(await response.json()).toEqual({ ok: true, data: tickets });
        });

        it('returns 404 for unknown operation and 405 for wrong method', async () => {
            const unknownResponse = await serviceDeskPost(
                jsonRequest('http://localhost/api/crm/service-desk', { op: 'unknownOp' }),
            );
            expect(unknownResponse.status).toBe(404);

            const wrongMethodResponse = await serviceDeskPost(
                new Request('http://localhost/api/crm/service-desk', { method: 'DELETE' }),
            );
            expect(wrongMethodResponse.status).toBe(405);
        });

        it('returns 401 when service rejects with Unauthorized and 403 on Forbidden', async () => {
            mocks.serviceDeskWorkspace.mockRejectedValueOnce(new Error('Unauthorized: session expired'));
            const unauth = await serviceDeskPost(
                jsonRequest('http://localhost/api/crm/service-desk', { op: 'getServiceDeskWorkspace' }),
            );
            expect(unauth.status).toBe(401);

            mocks.serviceDeskCreateTicket.mockRejectedValueOnce(
                new Error('Forbidden: server-side permission required'),
            );
            const forbidden = await serviceDeskPost(
                jsonRequest('http://localhost/api/crm/service-desk', {
                    op: 'createServiceDeskTicket',
                    args: [{ subject: 'Test' }],
                }),
            );
            expect(forbidden.status).toBe(403);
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

            mocks.goalsUpdateUser.mockRejectedValueOnce(new Error('Não autenticado'));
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

            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized: No active session'));
            const unauthRes = await pipelinePost(
                jsonRequest('http://localhost/api/crm/pipeline', { op: 'getPipelineData' }),
            );
            expect(unauthRes.status).toBe(401);

            mocks.requirePermission.mockRejectedValueOnce(
                new Error('Forbidden: server-side permission required'),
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
