import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { bindMailTokens, MAIL_COOKIES, newMailConnectionId } from '@crm/back/lib/mail-binding';
import type { ScopedOrderRow } from '@crm/back/lib/commercial-read-scope';

interface MockCookieEntry {
    name: string;
    value: string;
}

interface MockAdminRpcResult {
    data: unknown;
    error: { code?: string; message?: string } | null;
}

interface MockAdminQueryResult {
    data: unknown;
    count?: number | null;
    error: { message?: string } | null;
}

interface MockAdminQueryBuilder {
    select: ReturnType<typeof vi.fn<() => MockAdminQueryBuilder>>;
    eq: ReturnType<typeof vi.fn<() => MockAdminQueryBuilder>>;
    in: ReturnType<typeof vi.fn<() => MockAdminQueryBuilder>>;
    limit: ReturnType<typeof vi.fn<() => Promise<MockAdminQueryResult>>>;
    maybeSingle: ReturnType<typeof vi.fn<() => Promise<{ data: unknown; error: unknown }>>>;
}

interface MockAdminClient {
    from: ReturnType<typeof vi.fn<(table: string) => MockAdminQueryBuilder>>;
    rpc: ReturnType<typeof vi.fn<(fn: string, params?: Record<string, unknown>) => Promise<MockAdminRpcResult>>>;
}

interface MockContract {
    id: string;
    content_json?: { text?: string } | null;
    acceptance?: { matchesDocument: boolean } | null;
}

const mocks = vi.hoisted(() => ({
    cookieGet: vi.fn<(name: string) => MockCookieEntry | undefined>(),
    cookieSet: vi.fn<(name: string, value: string, options?: Record<string, unknown>) => void>(),
    cookieDelete: vi.fn<(name: string) => void>(),
    cookieGetAll: vi.fn<() => MockCookieEntry[]>(),
    headerGet: vi.fn<(name: string) => string | null>(),
    requireSessionContext: vi.fn<() => Promise<{ userId: string; organizationId: string }>>(),
    requirePermission: vi.fn<(permission: string) => Promise<{ userId: string; organizationId: string }>>(),
    createAdminClient: vi.fn<() => MockAdminClient>(),
    beginMailboxConnection: vi.fn<() => Promise<string>>(),
    readCommercialScope: vi.fn<
        (db: unknown, ctx: { userId: string; organizationId: string }) => Promise<{
            userId: string;
            organizationId: string;
            viewAll: boolean;
        }>
    >(),
    readScopedOrderRows: vi.fn<
        (db: unknown, scope: unknown, filter?: Record<string, unknown>) => Promise<ScopedOrderRow[]>
    >(),
    getDashboardMetrics: vi.fn<(userId: string, orgId: string) => Promise<Record<string, number>>>(),
    getContract: vi.fn<(userId: string, orgId: string, id: string) => Promise<MockContract>>(),
    renderToBuffer: vi.fn<(element: unknown) => Promise<Buffer>>(),
    getGenerativeModel: vi.fn<
        (config: Record<string, unknown>) => {
            generateContent: (prompt: string) => Promise<{ response: { text: () => string } }>;
        }
    >(),
    genaiGenerateContent: vi.fn<(params: Record<string, unknown>) => Promise<{ text?: string }>>(),
    logOperationalError: vi.fn<(operation: string, error?: unknown) => void>(),
    fetch: vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>(),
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

vi.mock('@crm/back/lib/auth-server', () => ({
    requireSessionContext: mocks.requireSessionContext,
}));

vi.mock('@crm/back/lib/server-authorization', () => ({
    requirePermission: mocks.requirePermission,
}));

vi.mock('@crm/back/lib/supabase/admin', () => ({
    createAdminClient: mocks.createAdminClient,
}));

vi.mock('@crm/back/lib/mail-connect', () => ({
    beginMailboxConnection: mocks.beginMailboxConnection,
}));

vi.mock('@crm/back/lib/commercial-read-scope', () => ({
    readCommercialScope: mocks.readCommercialScope,
    readScopedOrderRows: mocks.readScopedOrderRows,
}));

vi.mock('@crm/back/services/DashboardService', () => ({
    DashboardService: {
        getDashboardMetrics: mocks.getDashboardMetrics,
    },
}));

vi.mock('@crm/back/services/ContractService', () => ({
    ContractService: {
        getContract: mocks.getContract,
    },
}));

vi.mock('@react-pdf/renderer', () => ({
    renderToBuffer: mocks.renderToBuffer,
}));

vi.mock('@crm/back/pdf/ProposalPdfDocument', () => ({
    ProposalPdfDocument: () => null,
}));

vi.mock('@crm/back/pdf/ContractPdfDocument', () => ({
    ContractPdfDocument: () => null,
}));

vi.mock('@google/generative-ai', () => ({
    GoogleGenerativeAI: class MockGoogleGenerativeAI {
        getGenerativeModel(config: Record<string, unknown>) {
            return mocks.getGenerativeModel(config);
        }
    },
}));

vi.mock('@google/genai', () => ({
    GoogleGenAI: class MockGoogleGenAI {
        models = {
            generateContent: (params: Record<string, unknown>) => mocks.genaiGenerateContent(params),
        };
    },
}));

vi.mock('@crm/back/lib/operational-telemetry', () => ({
    observeApi: vi.fn(async (_name: string, handler: () => Promise<Response>) => handler()),
    logOperationalError: mocks.logOperationalError,
}));

import { POST as emailDisconnectPost } from '@/app/api/email/disconnect/route';
import { GET as emailMessageGet } from '@/app/api/email/message/route';
import { POST as emailPagePost } from '@/app/api/email/page/route';
import { POST as emailSendPost } from '@/app/api/email/send/route';
import { GET as emailSyncGet, POST as emailSyncPost } from '@/app/api/email/sync/route';
import { GET as emailsConnectGet } from '@/app/api/emails/connect/route';
import { GET as salesAlertsGet, POST as salesAlertsPost } from '@/app/api/sales/alerts/route';
import { POST as salesReconcilePost } from '@/app/api/sales/reconcile/route';
import { POST as customersImportPost } from '@/app/api/customers/import/route';
import { GET as assistantGet, POST as assistantPost } from '@/app/api/assistant/route';
import { POST as geminiExtractPost } from '@/app/api/gemini/extract/route';
import { POST as saveDraftPost } from '@/app/api/proposals/save-draft/route';
import { POST as proposalSignPost } from '@/app/api/proposals/sign/route';
import { GET as publicProposalGet } from '@/app/api/proposals/public/[token]/route';
import { POST as generatePdfPost } from '@/app/api/proposals/generate-pdf/route';
import { GET as contractPdfGet } from '@/app/api/contracts/[id]/pdf/route';

const TEST_SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';
const TEST_ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TEST_DEAL_ID = '22222222-2222-4222-8222-222222222222';
const TEST_ORDER_ID = '33333333-3333-4333-8333-333333333333';
const TEST_INSTALLMENT_ID = '44444444-4444-4444-8444-444444444444';
const TEST_ACCOUNT_ID = '55555555-5555-4555-8555-555555555555';
const TEST_PROPOSAL_ID = '66666666-6666-4666-8666-666666666666';
const TEST_CTX = { userId: TEST_USER_ID, organizationId: TEST_ORG_ID };

function buildMailCookieHeader(): string {
    const connectionId = newMailConnectionId();
    const access = 'ms-graph-access-token';
    const refresh = 'ms-graph-refresh-token';
    const binding = bindMailTokens(TEST_CTX, access, refresh, connectionId);
    return [
        `${MAIL_COOKIES.access}=${encodeURIComponent(access)}`,
        `${MAIL_COOKIES.refresh}=${encodeURIComponent(refresh)}`,
        `${MAIL_COOKIES.binding}=${encodeURIComponent(binding)}`,
        `${MAIL_COOKIES.connection}=${encodeURIComponent(connectionId)}`,
    ].join('; ');
}

function makeNextRequest(
    path: string,
    options?: {
        method?: string;
        body?: string;
        headers?: Record<string, string>;
        sameOrigin?: boolean;
        withMailCookies?: boolean;
    },
): NextRequest {
    const url = `http://localhost:3000${path}`;
    const headers = new Headers(options?.headers);
    if (options?.sameOrigin) {
        headers.set('origin', 'http://localhost:3000');
        headers.set('sec-fetch-site', 'same-origin');
    }
    if (options?.withMailCookies) {
        headers.set('cookie', buildMailCookieHeader());
    }
    return new NextRequest(url, {
        method: options?.method ?? 'GET',
        headers,
        body: options?.body,
    });
}

function makeAdminMock(overrides?: {
    rpcResult?: MockAdminRpcResult;
    queryResult?: MockAdminQueryResult;
    maybeSingleResult?: { data: unknown; error: unknown };
}): MockAdminClient {
    const builder = {} as MockAdminQueryBuilder;
    builder.select = vi.fn(() => builder);
    builder.eq = vi.fn(() => builder);
    builder.in = vi.fn(() => builder);
    builder.limit = vi.fn(
        async () => overrides?.queryResult ?? { data: [], count: 0, error: null },
    );
    builder.maybeSingle = vi.fn(
        async () => overrides?.maybeSingleResult ?? { data: null, error: null },
    );
    const client: MockAdminClient = {
        from: vi.fn(() => builder),
        rpc: vi.fn(async () => overrides?.rpcResult ?? { data: null, error: null }),
    };
    mocks.createAdminClient.mockReturnValue(client);
    return client;
}

describe('mail, AI, sales, proposals, and contracts API routes', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv('SESSION_SECRET', TEST_SESSION_SECRET);
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', '');
        vi.stubEnv('GEMINI_API_KEY', '');
        vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', '');
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-2.5-flash');
        vi.stubGlobal('fetch', mocks.fetch);
        mocks.cookieGetAll.mockReturnValue([]);
        mocks.headerGet.mockReturnValue(null);
        mocks.requireSessionContext.mockResolvedValue(TEST_CTX);
        mocks.requirePermission.mockResolvedValue(TEST_CTX);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    describe('Microsoft mail routes (/api/email/* and /api/emails/connect)', () => {
        it('POST /api/email/disconnect blocks cross-origin (403), unauthenticated (401), and clears cookies on success', async () => {
            const crossOrigin = await emailDisconnectPost(
                makeNextRequest('/api/email/disconnect', { method: 'POST' }),
            );
            expect(crossOrigin.status).toBe(403);

            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await emailDisconnectPost(
                makeNextRequest('/api/email/disconnect', { method: 'POST', sameOrigin: true }),
            );
            expect(unauth.status).toBe(401);

            const ok = await emailDisconnectPost(
                makeNextRequest('/api/email/disconnect', { method: 'POST', sameOrigin: true }),
            );
            expect(ok.status).toBe(200);
            expect(await ok.json()).toEqual({
                success: true,
                disconnected: true,
                providerRevoked: false,
            });
            const setCookies = ok.headers.getSetCookie();
            for (const name of Object.values(MAIL_COOKIES)) {
                expect(setCookies.some((c) => c.startsWith(`${name}=`) && c.includes('Max-Age=0'))).toBe(true);
            }
        });

        it('GET /api/email/message enforces session/mailbox auth (401), validates id (400), and returns text message', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await emailMessageGet(makeNextRequest('/api/email/message?id=msg-1'));
            expect(unauth.status).toBe(401);

            const invalidId = await emailMessageGet(
                makeNextRequest('/api/email/message?id=../../secret', { withMailCookies: true }),
            );
            expect(invalidId.status).toBe(400);

            mocks.fetch.mockResolvedValueOnce(
                Response.json({
                    id: 'msg-123',
                    from: { emailAddress: { name: 'Cliente', address: 'cliente@empresa.com' } },
                    subject: 'Proposta aprovada',
                    bodyPreview: 'Olá equipe',
                    receivedDateTime: '2026-12-01T12:00:00Z',
                    isRead: true,
                    categories: [],
                    hasAttachments: false,
                    body: { contentType: 'text', content: 'Conteúdo plano do e-mail' },
                }),
            );
            const ok = await emailMessageGet(
                makeNextRequest('/api/email/message?id=msg-123', { withMailCookies: true }),
            );
            expect(ok.status).toBe(200);
            const body = (await ok.json()) as { message: { id: string; body: string } };
            expect(body.message.id).toBe('msg-123');
            expect(body.message.body).toBe('Conteúdo plano do e-mail');
        });

        it('POST /api/email/page enforces same-origin (403), auth (401), payload bounds (413), and cursor validation (400)', async () => {
            const crossOrigin = await emailPagePost(
                makeNextRequest('/api/email/page', {
                    method: 'POST',
                    body: JSON.stringify({ folder: 'inbox', cursor: 'abc' }),
                }),
            );
            expect(crossOrigin.status).toBe(403);

            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await emailPagePost(
                makeNextRequest('/api/email/page', {
                    method: 'POST',
                    sameOrigin: true,
                    body: JSON.stringify({ folder: 'inbox', cursor: 'abc' }),
                }),
            );
            expect(unauth.status).toBe(401);

            const tooLarge = await emailPagePost(
                makeNextRequest('/api/email/page', {
                    method: 'POST',
                    sameOrigin: true,
                    withMailCookies: true,
                    headers: { 'content-length': '20000' },
                    body: '{}',
                }),
            );
            expect(tooLarge.status).toBe(413);

            const invalidFolder = await emailPagePost(
                makeNextRequest('/api/email/page', {
                    method: 'POST',
                    sameOrigin: true,
                    withMailCookies: true,
                    body: JSON.stringify({ folder: 'unknown-folder', cursor: 'abc' }),
                }),
            );
            expect(invalidFolder.status).toBe(400);
        });

        it('POST /api/email/send enforces auth (401), validates fields (400), and accepts valid send (202)', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await emailSendPost(
                makeNextRequest('/api/email/send', {
                    method: 'POST',
                    sameOrigin: true,
                    body: JSON.stringify({ to: 'a@b.com', subject: 'Hi', body: 'Hello' }),
                }),
            );
            expect(unauth.status).toBe(401);

            const badInput = await emailSendPost(
                makeNextRequest('/api/email/send', {
                    method: 'POST',
                    sameOrigin: true,
                    withMailCookies: true,
                    body: JSON.stringify({ to: 'not-an-email', subject: '', body: '' }),
                }),
            );
            expect(badInput.status).toBe(400);

            mocks.fetch.mockResolvedValueOnce(new Response(null, { status: 202 }));
            const accepted = await emailSendPost(
                makeNextRequest('/api/email/send', {
                    method: 'POST',
                    sameOrigin: true,
                    withMailCookies: true,
                    body: JSON.stringify({
                        to: 'buyer@client.com',
                        subject: 'Proposta Comercial',
                        body: 'Segue proposta para revisão.',
                    }),
                }),
            );
            expect(accepted.status).toBe(202);
            expect(await accepted.json()).toEqual({
                success: true,
                accepted: true,
                deliveryConfirmed: false,
            });
        });

        it('GET and POST /api/email/sync enforce auth/folder validation and ingest sender metadata', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauthGet = await emailSyncGet(makeNextRequest('/api/email/sync?folder=inbox'));
            expect(unauthGet.status).toBe(401);

            const badFolder = await emailSyncGet(
                makeNextRequest('/api/email/sync?folder=notafolder', { withMailCookies: true }),
            );
            expect(badFolder.status).toBe(400);

            mocks.fetch
                .mockResolvedValueOnce(
                    Response.json({
                        value: [
                            {
                                id: 'm1',
                                from: { emailAddress: { name: 'Ana', address: 'ana@cliente.com' } },
                                subject: 'Orçamento',
                                bodyPreview: 'Preview',
                                receivedDateTime: '2026-12-01T10:00:00Z',
                                isRead: false,
                                categories: [],
                                hasAttachments: false,
                            },
                        ],
                    }),
                )
                .mockResolvedValueOnce(
                    Response.json({
                        id: 'ms-user-1',
                        displayName: 'Vendedor CRM',
                        mail: 'vendedor@infodive.com.br',
                        userPrincipalName: 'vendedor@infodive.com.br',
                    }),
                );

            const syncRead = await emailSyncGet(
                makeNextRequest('/api/email/sync?folder=inbox', { withMailCookies: true }),
            );
            expect(syncRead.status).toBe(200);
            const readJson = (await syncRead.json()) as {
                emails: Array<{ id: string }>;
                profile: { displayName: string };
            };
            expect(readJson.emails).toHaveLength(1);
            expect(readJson.profile.displayName).toBe('Vendedor CRM');

            mocks.fetch.mockResolvedValueOnce(
                Response.json({
                    value: [
                        {
                            id: 'm1',
                            from: { emailAddress: { name: 'Ana', address: 'ANA@Cliente.com' } },
                            subject: 'Orçamento',
                            bodyPreview: 'Preview',
                            receivedDateTime: '2026-12-01T10:00:00Z',
                            isRead: false,
                            categories: [],
                            hasAttachments: false,
                        },
                    ],
                }),
            );
            const admin = makeAdminMock({
                rpcResult: { data: { success: true, created: 1, skipped: 0, processed: 1 }, error: null },
            });
            const syncContacts = await emailSyncPost(
                makeNextRequest('/api/email/sync', {
                    method: 'POST',
                    sameOrigin: true,
                    withMailCookies: true,
                }),
            );
            expect(syncContacts.status).toBe(200);
            expect(admin.rpc).toHaveBeenCalledWith('crm_ingest_mail_senders', {
                p_org: TEST_ORG_ID,
                p_actor: TEST_USER_ID,
                p_senders: [{ email: 'ana@cliente.com', name: 'Ana' }],
            });
            expect(await syncContacts.json()).toEqual({
                success: true,
                created: 1,
                skipped: 0,
                processed: 1,
            });
        });

        it('GET /api/emails/connect enforces auth (401), returns OAuth URL (200), and handles failure (400)', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await emailsConnectGet();
            expect(unauth.status).toBe(401);
            expect(await unauth.json()).toEqual({ error: 'Unauthorized' });

            mocks.beginMailboxConnection.mockResolvedValueOnce('https://login.microsoftonline.com/oauth');
            const ok = await emailsConnectGet();
            expect(ok.status).toBe(200);
            expect(ok.headers.get('Cache-Control')).toBe('private, no-store');
            expect(await ok.json()).toEqual({ url: 'https://login.microsoftonline.com/oauth' });

            mocks.beginMailboxConnection.mockRejectedValueOnce(new Error('config missing'));
            const fail = await emailsConnectGet();
            expect(fail.status).toBe(400);
        });
    });

    describe('sales alerts and reconciliation routes (/api/sales/alerts, /api/sales/reconcile)', () => {
        it('GET /api/sales/alerts generates overdue and stale order alerts from scoped rows', async () => {
            makeAdminMock();
            mocks.readCommercialScope.mockResolvedValue({ ...TEST_CTX, viewAll: true });
            const oldDate = new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString();
            const pastDue = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
            mocks.readScopedOrderRows.mockResolvedValue([
                {
                    id: TEST_ORDER_ID,
                    organization_id: TEST_ORG_ID,
                    deal_id: TEST_DEAL_ID,
                    status: 'pedido_gerado',
                    total_value: 15000,
                    billing_entity: 'infodive',
                    created_by: TEST_USER_ID,
                    created_at: oldDate,
                    updated_at: oldDate,
                    items: [],
                    installments: [
                        {
                            id: TEST_INSTALLMENT_ID,
                            organization_id: TEST_ORG_ID,
                            sales_order_id: TEST_ORDER_ID,
                            due_date: pastDue,
                            status: 'overdue',
                        },
                    ],
                    deal: {
                        id: TEST_DEAL_ID,
                        organization_id: TEST_ORG_ID,
                        title: 'Firewall Enterprise',
                        customer: {
                            id: TEST_ACCOUNT_ID,
                            organization_id: TEST_ORG_ID,
                            name: 'Empresa Alpha',
                        },
                    },
                },
            ]);

            const response = await salesAlertsGet(makeNextRequest('/api/sales/alerts'));

            expect(response.status).toBe(200);
            const payload = (await response.json()) as {
                success: boolean;
                alerts: Array<{ type: string; severity: string }>;
            };
            expect(payload.success).toBe(true);
            expect(payload.alerts.map((a) => a.type)).toEqual([
                'faturamento_atrasado',
                'pagamento_atrasado',
                'inatividade',
            ]);
        });

        it('POST /api/sales/alerts enforces external AI policy (503 when disabled) and input validation (400)', async () => {
            const disabled = await salesAlertsPost(
                makeNextRequest('/api/sales/alerts', {
                    method: 'POST',
                    body: JSON.stringify({ orderId: TEST_ORDER_ID, alertType: 'pagamento_atrasado' }),
                }),
            );
            expect(disabled.status).toBe(503);

            vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', 'true');
            const invalidInput = await salesAlertsPost(
                makeNextRequest('/api/sales/alerts', {
                    method: 'POST',
                    body: JSON.stringify({ orderId: 'not-a-uuid', alertType: 'pagamento_atrasado' }),
                }),
            );
            expect(invalidInput.status).toBe(400);
            expect(await invalidInput.json()).toEqual({ error: 'Pedido ou alerta inválido.' });
        });

        it('POST /api/sales/reconcile enforces feature gate (503) and statement validation (400)', async () => {
            const disabled = await salesReconcilePost(
                makeNextRequest('/api/sales/reconcile', {
                    method: 'POST',
                    body: JSON.stringify({ statementText: 'PIX 1500,00 Empresa Alpha' }),
                }),
            );
            expect(disabled.status).toBe(503);

            vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', 'true');
            vi.stubEnv('GEMINI_API_KEY', 'test-gemini-secret-key');
            const emptyStatement = await salesReconcilePost(
                makeNextRequest('/api/sales/reconcile', {
                    method: 'POST',
                    body: JSON.stringify({ statementText: '   ' }),
                }),
            );
            expect(emptyStatement.status).toBe(400);
            expect(await emptyStatement.json()).toEqual({
                success: false,
                error: 'Statement text is required',
            });
        });

        it('POST /api/sales/reconcile sends GEMINI_API_KEY exclusively in x-goog-api-key header and NEVER in URL query string', async () => {
            const geminiSecret = 'AIzaSy-secret-key-must-stay-in-header';
            vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', 'true');
            vi.stubEnv('GEMINI_API_KEY', geminiSecret);

            const statementText = '01/12/2026 PIX RECEBIDO EMPRESA ALPHA R$ 5.000,00';
            makeAdminMock({
                queryResult: {
                    count: 1,
                    error: null,
                    data: [
                        {
                            id: TEST_INSTALLMENT_ID,
                            amount: 5000,
                            due_date: '2026-12-01',
                            status: 'pending',
                            sales_order: {
                                id: TEST_ORDER_ID,
                                organization_id: TEST_ORG_ID,
                                deal_id: TEST_DEAL_ID,
                                deal: {
                                    id: TEST_DEAL_ID,
                                    organization_id: TEST_ORG_ID,
                                    account_id: TEST_ACCOUNT_ID,
                                    title: 'Contrato Firewall',
                                    customer: {
                                        id: TEST_ACCOUNT_ID,
                                        organization_id: TEST_ORG_ID,
                                        name: 'Empresa Alpha',
                                    },
                                },
                            },
                        },
                    ],
                },
            });

            mocks.fetch.mockResolvedValueOnce(
                Response.json({
                    candidates: [
                        {
                            content: {
                                parts: [
                                    {
                                        text: JSON.stringify({
                                            matches: [
                                                {
                                                    installment_id: TEST_INSTALLMENT_ID,
                                                    statement_entry: 'PIX RECEBIDO EMPRESA ALPHA R$ 5.000,00',
                                                    confidence: 0.96,
                                                    reason: 'Valor e cliente compatíveis.',
                                                },
                                            ],
                                        }),
                                    },
                                ],
                            },
                        },
                    ],
                }),
            );

            const response = await salesReconcilePost(
                makeNextRequest('/api/sales/reconcile', {
                    method: 'POST',
                    body: JSON.stringify({ statementText }),
                }),
            );

            expect(response.status).toBe(200);
            expect(mocks.fetch).toHaveBeenCalledTimes(1);

            const [rawUrl, requestInit] = mocks.fetch.mock.calls[0] ?? [];
            const calledUrl = String(rawUrl);
            expect(calledUrl).toBe(
                'https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent',
            );
            expect(calledUrl).not.toContain('?key=');
            expect(calledUrl).not.toContain('key=');
            expect(calledUrl).not.toContain(geminiSecret);
            expect(new URL(calledUrl).search).toBe('');

            const sentHeaders = new Headers(requestInit?.headers);
            expect(sentHeaders.get('x-goog-api-key')).toBe(geminiSecret);
            expect(sentHeaders.get('content-type')).toBe('application/json');

            expect(await response.json()).toEqual({
                success: true,
                data: {
                    matches: [
                        {
                            installment_id: TEST_INSTALLMENT_ID,
                            statement_entry: 'PIX RECEBIDO EMPRESA ALPHA R$ 5.000,00',
                            confidence: 0.96,
                            reason: 'Valor e cliente compatíveis.',
                        },
                    ],
                },
            });
        });

        it('POST /api/sales/reconcile returns 422 when AI fabricates an unknown installment_id', async () => {
            vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', 'true');
            vi.stubEnv('GEMINI_API_KEY', 'test-gemini-secret-key');

            makeAdminMock({
                queryResult: {
                    count: 1,
                    error: null,
                    data: [
                        {
                            id: TEST_INSTALLMENT_ID,
                            amount: 5000,
                            due_date: '2026-12-01',
                            status: 'pending',
                            sales_order: {
                                id: TEST_ORDER_ID,
                                organization_id: TEST_ORG_ID,
                                deal_id: null,
                                deal: null,
                            },
                        },
                    ],
                },
            });

            mocks.fetch.mockResolvedValueOnce(
                Response.json({
                    candidates: [
                        {
                            content: {
                                parts: [
                                    {
                                        text: JSON.stringify({
                                            matches: [
                                                {
                                                    installment_id: '99999999-9999-4999-8999-999999999999',
                                                    statement_entry: 'PIX 5000',
                                                    confidence: 0.9,
                                                    reason: 'Fabricated ID',
                                                },
                                            ],
                                        }),
                                    },
                                ],
                            },
                        },
                    ],
                }),
            );

            const response = await salesReconcilePost(
                makeNextRequest('/api/sales/reconcile', {
                    method: 'POST',
                    body: JSON.stringify({ statementText: 'PIX 5000' }),
                }),
            );

            expect(response.status).toBe(422);
        });
    });

    describe('AI and import routes (/api/customers/import, /api/assistant, /api/gemini/extract)', () => {
        it('POST /api/customers/import enforces external AI policy (503), validates input (400), and parses mapped JSON', async () => {
            const disabled = await customersImportPost(
                new Request('http://localhost/api/customers/import', {
                    method: 'POST',
                    body: JSON.stringify({
                        fileName: 'clientes.csv',
                        fileContent: 'name,cnpj\nAlpha,00000000000191',
                        contentType: 'text/csv',
                    }),
                }),
            );
            expect(disabled.status).toBe(503);

            vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'customer-import');
            vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');

            const invalidInput = await customersImportPost(
                new Request('http://localhost/api/customers/import', {
                    method: 'POST',
                    body: JSON.stringify({
                        fileName: 'clientes.csv',
                        fileContent: '   ',
                        contentType: 'text/csv',
                    }),
                }),
            );
            expect(invalidInput.status).toBe(400);

            mocks.fetch.mockResolvedValueOnce(
                Response.json({
                    candidates: [
                        {
                            finishReason: 'STOP',
                            content: {
                                parts: [
                                    {
                                        text: JSON.stringify({
                                            mappedData: [{ name: 'Alpha', cnpj: '00000000000191', contacts: [] }],
                                            stats: { totalDetected: 1, confidenceScore: 0.95 },
                                        }),
                                    },
                                ],
                            },
                        },
                    ],
                }),
            );

            const ok = await customersImportPost(
                new Request('http://localhost/api/customers/import', {
                    method: 'POST',
                    body: JSON.stringify({
                        fileName: 'clientes.csv',
                        fileContent: 'name,cnpj\nAlpha,00000000000191',
                        contentType: 'text/csv',
                    }),
                }),
            );
            expect(ok.status).toBe(200);
            expect(await ok.json()).toEqual({
                mappedData: [{ name: 'Alpha', cnpj: '00000000000191', contacts: [] }],
                stats: { totalDetected: 1, confidenceScore: 0.95 },
            });
        });

        it('GET and POST /api/assistant enforce session auth (401), external AI policy (503), confirmation (400), and return summary/answer', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauthGet = await assistantGet();
            expect(unauthGet.status).toBe(401);

            mocks.getDashboardMetrics.mockResolvedValue({
                totalPipeline: 120000,
                weightedForecast: 60000,
                totalDeals: 10,
                wonDeals: 3,
                lostDeals: 2,
                wonThisMonth: 1,
                winRate: 60,
                stagnantDeals: 1,
            });
            const summaryRes = await assistantGet();
            expect(summaryRes.status).toBe(200);
            const summaryJson = (await summaryRes.json()) as {
                success: boolean;
                externalEnabled: boolean;
                summary: { open: number; pipeline: number };
            };
            expect(summaryJson.success).toBe(true);
            expect(summaryJson.externalEnabled).toBe(false);
            expect(summaryJson.summary.open).toBe(5);
            expect(summaryJson.summary.pipeline).toBe(120000);

            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauthPost = await assistantPost(
                new Request('http://localhost/api/assistant', {
                    method: 'POST',
                    body: JSON.stringify({ question: 'Resumo?', confirmExternal: true }),
                }),
            );
            expect(unauthPost.status).toBe(401);

            const disabledPost = await assistantPost(
                new Request('http://localhost/api/assistant', {
                    method: 'POST',
                    body: JSON.stringify({ question: 'Resumo?', confirmExternal: true }),
                }),
            );
            expect(disabledPost.status).toBe(503);

            vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'assistant');
            vi.stubEnv('GEMINI_API_KEY', 'assistant-secret-key');

            const unconfirmed = await assistantPost(
                new Request('http://localhost/api/assistant', {
                    method: 'POST',
                    body: JSON.stringify({ question: 'Resumo?', confirmExternal: false }),
                }),
            );
            expect(unconfirmed.status).toBe(400);

            mocks.fetch.mockResolvedValueOnce(
                Response.json({
                    candidates: [
                        {
                            finishReason: 'STOP',
                            content: {
                                parts: [{ text: JSON.stringify({ answer: 'Existem 5 negócios abertos.' }) }],
                            },
                        },
                    ],
                }),
            );
            const okPost = await assistantPost(
                new Request('http://localhost/api/assistant', {
                    method: 'POST',
                    body: JSON.stringify({ question: 'Quantos negócios abertos?', confirmExternal: true }),
                }),
            );
            expect(okPost.status).toBe(200);
            const [calledUrl, init] = mocks.fetch.mock.calls[0] ?? [];
            expect(String(calledUrl)).not.toContain('?key=');
            expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('assistant-secret-key');
            const okJson = (await okPost.json()) as { success: boolean; source: string; answer: string };
            expect(okJson.success).toBe(true);
            expect(okJson.source).toBe('external_ai');
            expect(okJson.answer).toBe('Existem 5 negócios abertos.');
        });

        it('POST /api/gemini/extract enforces auth (401), external AI policy (503), MIME validation (400), and filters blacklisted rows', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await geminiExtractPost(
                new Request('http://localhost/api/gemini/extract', { method: 'POST', body: '{}' }),
            );
            expect(unauth.status).toBe(401);

            const disabled = await geminiExtractPost(
                new Request('http://localhost/api/gemini/extract', { method: 'POST', body: '{}' }),
            );
            expect(disabled.status).toBe(503);

            vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'product-extraction');
            vi.stubEnv('GEMINI_API_KEY', 'extract-secret-key');
            vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-2.5-flash');

            const badMime = await geminiExtractPost(
                new Request('http://localhost/api/gemini/extract', {
                    method: 'POST',
                    body: JSON.stringify({ imageData: 'YWJjZA==', mimeType: 'text/plain' }),
                }),
            );
            expect(badMime.status).toBe(400);

            mocks.fetch.mockResolvedValueOnce(
                Response.json({
                    candidates: [
                        {
                            finishReason: 'STOP',
                            content: {
                                parts: [
                                    {
                                        text: JSON.stringify([
                                            { name: 'Valor Total', sku: '', quantity: 1, unit_price: 1000, total: 1000 },
                                            {
                                                name: 'Servidor Rack 2U',
                                                sku: 'SRV-2U',
                                                quantity: 2,
                                                unit_price: 25000,
                                                total: 50000,
                                                category: 'Hardware',
                                                subcategory: 'Servidor',
                                            },
                                        ]),
                                    },
                                ],
                            },
                        },
                    ],
                }),
            );

            const ok = await geminiExtractPost(
                new Request('http://localhost/api/gemini/extract', {
                    method: 'POST',
                    body: JSON.stringify({ imageData: 'YWJjZA==', mimeType: 'image/png' }),
                }),
            );
            expect(ok.status).toBe(200);
            expect(await ok.json()).toEqual({
                products: [
                    {
                        name: 'Servidor Rack 2U',
                        sku: 'SRV-2U',
                        quantity: 2,
                        unit_price: 25000,
                        total: 50000,
                        category: 'Hardware',
                        subcategory: 'Servidor',
                    },
                ],
                source: 'external_draft',
                requiresReview: true,
            });
        });
    });

    describe('proposals and contract PDF routes', () => {
        const validDraftBody = {
            dealId: TEST_DEAL_ID,
            activeSections: ['cover', 'investment'],
            editableTexts: { proposalTitle: 'Proposta Storage' },
            config: { template: 'modern' },
        };

        it('POST /api/proposals/save-draft enforces auth (401), payload validation (400), and persists draft (200)', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await saveDraftPost(
                new Request('http://localhost/api/proposals/save-draft', {
                    method: 'POST',
                    body: JSON.stringify(validDraftBody),
                }),
            );
            expect(unauth.status).toBe(401);

            const invalid = await saveDraftPost(
                new Request('http://localhost/api/proposals/save-draft', {
                    method: 'POST',
                    body: JSON.stringify({ dealId: 'not-a-uuid' }),
                }),
            );
            expect(invalid.status).toBe(400);

            makeAdminMock({
                rpcResult: {
                    error: null,
                    data: {
                        id: TEST_PROPOSAL_ID,
                        number: '2026-001',
                        title: 'Proposta Storage',
                        status: 'draft',
                        version: 2,
                        deal_id: TEST_DEAL_ID,
                        organization_id: TEST_ORG_ID,
                        products_json: [],
                        content_json: {
                            activeSections: ['cover', 'investment'],
                            editableTexts: { proposalTitle: 'Proposta Storage' },
                            config: { template: 'modern' },
                        },
                    },
                },
            });

            const ok = await saveDraftPost(
                new Request('http://localhost/api/proposals/save-draft', {
                    method: 'POST',
                    body: JSON.stringify(validDraftBody),
                }),
            );
            expect(ok.status).toBe(200);
            expect(await ok.json()).toEqual({
                success: true,
                proposalId: TEST_PROPOSAL_ID,
                version: 2,
            });
        });

        it('POST /api/proposals/sign validates terms, token, signature format (400), and succeeds with certificate hash (200)', async () => {
            const missingTerms = await proposalSignPost(
                makeNextRequest('/api/proposals/sign', {
                    method: 'POST',
                    body: JSON.stringify({
                        agreedToTerms: false,
                        token: 'abcdef1234567890',
                        signatureData: 'data:image/png;base64,YWJjZA==',
                        signatureType: 'draw',
                        signerName: 'Maria Silva',
                        signerEmail: 'maria@cliente.com',
                    }),
                }),
            );
            expect(missingTerms.status).toBe(400);

            const shortToken = await proposalSignPost(
                makeNextRequest('/api/proposals/sign', {
                    method: 'POST',
                    body: JSON.stringify({
                        agreedToTerms: true,
                        token: 'short',
                        signatureData: 'data:image/png;base64,YWJjZA==',
                        signatureType: 'draw',
                        signerName: 'Maria Silva',
                        signerEmail: 'maria@cliente.com',
                    }),
                }),
            );
            expect(shortToken.status).toBe(400);

            const certHash = 'a'.repeat(64);
            makeAdminMock({
                rpcResult: {
                    error: null,
                    data: {
                        success: true,
                        signatureId: 'sig-123',
                        certificateHash: certHash,
                        replayed: false,
                    },
                },
            });

            const ok = await proposalSignPost(
                makeNextRequest('/api/proposals/sign', {
                    method: 'POST',
                    headers: { 'x-forwarded-for': '203.0.113.10', 'user-agent': 'Vitest' },
                    body: JSON.stringify({
                        agreedToTerms: true,
                        token: 'abcdef1234567890',
                        signatureData: 'data:image/png;base64,YWJjZA==',
                        signatureType: 'draw',
                        signerName: 'Maria Silva',
                        signerEmail: 'MARIA@Cliente.com',
                    }),
                }),
            );
            expect(ok.status).toBe(200);
            expect(ok.headers.get('Cache-Control')).toBe('private, no-store');
            expect(await ok.json()).toEqual({
                success: true,
                signatureId: 'sig-123',
                certificateHash: certHash,
                replayed: false,
            });
        });

        it('GET /api/proposals/public/[token] rejects invalid/missing token (400), returns 404 when not found, and sanitizes public payload (200)', async () => {
            makeAdminMock();

            const missing = await publicProposalGet(
                makeNextRequest('/api/proposals/public/'),
                { params: Promise.resolve({ token: '' }) },
            );
            expect(missing.status).toBe(400);
            expect(await missing.json()).toEqual({ error: 'Token não fornecido' });

            const tooShort = await publicProposalGet(
                makeNextRequest('/api/proposals/public/abc123'),
                { params: Promise.resolve({ token: 'abc123' }) },
            );
            expect(tooShort.status).toBe(400);

            makeAdminMock({ rpcResult: { data: null, error: null } });
            const notFound = await publicProposalGet(
                makeNextRequest('/api/proposals/public/abcdef1234567890'),
                { params: Promise.resolve({ token: 'abcdef1234567890' }) },
            );
            expect(notFound.status).toBe(404);
            expect(await notFound.json()).toEqual({
                error: 'Proposta não encontrada ou não disponível',
            });

            makeAdminMock({
                rpcResult: {
                    error: null,
                    data: {
                        id: TEST_PROPOSAL_ID,
                        title: 'Proposta Pública',
                        number: '2026-042',
                        status: 'sent',
                        version: 1,
                        company_name: 'Cliente Beta',
                        subtotal: 10000,
                        discount: 0,
                        total: 10000,
                        allow_signature: true,
                        content_json: {
                            activeSections: ['cover'],
                            internalSecretNote: 'MUST_NOT_LEAK',
                            config: { template: 'modern', privateFlag: true },
                        },
                        products_json: [
                            { id: 'p1', name: 'Switch 48p', quantity: 1, unit_price: 10000, cost: 4000 },
                        ],
                    },
                },
            });

            const found = await publicProposalGet(
                makeNextRequest('/api/proposals/public/abcdef1234567890'),
                { params: Promise.resolve({ token: 'abcdef1234567890' }) },
            );
            expect(found.status).toBe(200);
            expect(found.headers.get('Cache-Control')).toBe('private, no-store');
            expect(found.headers.get('Referrer-Policy')).toBe('no-referrer');
            const mapped = (await found.json()) as {
                id: string;
                content: Record<string, unknown>;
                products: Array<Record<string, unknown>>;
            };
            expect(mapped.id).toBe(TEST_PROPOSAL_ID);
            expect(mapped.content).not.toHaveProperty('internalSecretNote');
            expect(mapped.products[0]).not.toHaveProperty('cost');
        });

        it('POST /api/proposals/generate-pdf enforces auth (401), validation (400), and streams PDF buffer (200)', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await generatePdfPost(
                new Request('http://localhost/api/proposals/generate-pdf', {
                    method: 'POST',
                    body: JSON.stringify(validDraftBody),
                }),
            );
            expect(unauth.status).toBe(401);

            const invalid = await generatePdfPost(
                new Request('http://localhost/api/proposals/generate-pdf', {
                    method: 'POST',
                    body: JSON.stringify({ dealId: 'bad-id' }),
                }),
            );
            expect(invalid.status).toBe(400);

            makeAdminMock({
                rpcResult: {
                    error: null,
                    data: {
                        id: TEST_PROPOSAL_ID,
                        number: '2026-099',
                        title: 'Proposta Storage',
                        status: 'draft',
                        deal_id: TEST_DEAL_ID,
                        organization_id: TEST_ORG_ID,
                        products_json: [],
                        content_json: {
                            activeSections: ['cover', 'investment'],
                            editableTexts: { proposalTitle: 'Proposta Storage' },
                            config: { template: 'modern' },
                        },
                    },
                },
                maybeSingleResult: { data: { value: { primary_color: '#112233' } }, error: null },
            });
            mocks.renderToBuffer.mockResolvedValueOnce(Buffer.from('%PDF-1.4-mock'));

            const ok = await generatePdfPost(
                new Request('http://localhost/api/proposals/generate-pdf', {
                    method: 'POST',
                    body: JSON.stringify(validDraftBody),
                }),
            );
            expect(ok.status).toBe(200);
            expect(ok.headers.get('Content-Type')).toBe('application/pdf');
            expect(ok.headers.get('X-Proposal-Id')).toBe(TEST_PROPOSAL_ID);
            expect(ok.headers.get('X-Proposal-Number')).toBe('2026-099');
            const bytes = new Uint8Array(await ok.arrayBuffer());
            expect(Buffer.from(bytes).toString('utf8')).toBe('%PDF-1.4-mock');
        });

        it('GET /api/contracts/[id]/pdf enforces auth (401), missing contract (404), conflict states (409), and returns PDF (200)', async () => {
            mocks.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            const unauth = await contractPdfGet(
                new Request('http://localhost/api/contracts/c-1/pdf'),
                { params: Promise.resolve({ id: 'c-1' }) },
            );
            expect(unauth.status).toBe(401);

            mocks.getContract.mockRejectedValueOnce(new Error('Not found'));
            const notFound = await contractPdfGet(
                new Request('http://localhost/api/contracts/c-missing/pdf'),
                { params: Promise.resolve({ id: 'c-missing' }) },
            );
            expect(notFound.status).toBe(404);

            mocks.getContract.mockResolvedValueOnce({
                id: 'c-empty',
                content_json: { text: '   ' },
            });
            const emptyText = await contractPdfGet(
                new Request('http://localhost/api/contracts/c-empty/pdf'),
                { params: Promise.resolve({ id: 'c-empty' }) },
            );
            expect(emptyText.status).toBe(409);

            mocks.getContract.mockResolvedValueOnce({
                id: 'c-mismatch',
                content_json: { text: 'Cláusula 1 - Objeto' },
                acceptance: { matchesDocument: false },
            });
            const mismatch = await contractPdfGet(
                new Request('http://localhost/api/contracts/c-mismatch/pdf'),
                { params: Promise.resolve({ id: 'c-mismatch' }) },
            );
            expect(mismatch.status).toBe(409);

            mocks.getContract.mockResolvedValueOnce({
                id: 'c-ok',
                content_json: { text: 'Cláusula 1 - Prestação de serviços de TI.' },
                acceptance: { matchesDocument: true },
            });
            mocks.renderToBuffer.mockResolvedValueOnce(Buffer.from('%PDF-1.4-contract'));

            const ok = await contractPdfGet(
                new Request('http://localhost/api/contracts/c-ok/pdf'),
                { params: Promise.resolve({ id: 'c-ok' }) },
            );
            expect(ok.status).toBe(200);
            expect(ok.headers.get('Content-Type')).toBe('application/pdf');
            expect(ok.headers.get('Cache-Control')).toBe('private, no-store');
            expect(ok.headers.get('X-Content-Type-Options')).toBe('nosniff');
            expect(ok.headers.get('Content-Disposition')).toBe('attachment; filename="contrato-c-ok.pdf"');
            const pdfBytes = new Uint8Array(await ok.arrayBuffer());
            expect(Buffer.from(pdfBytes).toString('utf8')).toBe('%PDF-1.4-contract');
        });
    });
});
