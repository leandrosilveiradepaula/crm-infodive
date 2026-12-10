import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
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

const mocks = vi.hoisted(() => ({
    cookieGet: vi.fn<(name: string) => MockCookieEntry | undefined>(),
    cookieSet: vi.fn<(name: string, value: string, options?: Record<string, unknown>) => void>(),
    cookieDelete: vi.fn<(name: string) => void>(),
    cookieGetAll: vi.fn<() => MockCookieEntry[]>(),
    headerGet: vi.fn<(name: string) => string | null>(),
    requireSessionContext: vi.fn<() => Promise<{ userId: string; organizationId: string }>>(),
    requirePermission: vi.fn<(permission: string) => Promise<{ userId: string; organizationId: string }>>(),
    createAdminClient: vi.fn<() => MockAdminClient>(),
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
    renderToBuffer: vi.fn<(element: unknown) => Promise<Buffer>>(),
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

vi.mock('@crm/back/lib/commercial-read-scope', () => ({
    readCommercialScope: mocks.readCommercialScope,
    readScopedOrderRows: mocks.readScopedOrderRows,
}));

vi.mock('@react-pdf/renderer', () => ({
    renderToBuffer: mocks.renderToBuffer,
}));

vi.mock('@crm/back/pdf/ProposalPdfDocument', () => ({
    ProposalPdfDocument: () => null,
}));

vi.mock('@crm/back/lib/operational-telemetry', () => ({
    observeApi: vi.fn(async (_name: string, handler: () => Promise<Response>) => handler()),
    logOperationalError: mocks.logOperationalError,
}));

import { GET as salesAlertsGet } from '@/app/api/sales/alerts/route';
import { POST as saveDraftPost } from '@/app/api/proposals/save-draft/route';
import { POST as proposalSignPost } from '@/app/api/proposals/sign/route';
import { GET as publicProposalGet } from '@/app/api/proposals/public/[token]/route';
import { POST as generatePdfPost } from '@/app/api/proposals/generate-pdf/route';

const TEST_SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';
const TEST_ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TEST_DEAL_ID = '22222222-2222-4222-8222-222222222222';
const TEST_ORDER_ID = '33333333-3333-4333-8333-333333333333';
const TEST_INSTALLMENT_ID = '44444444-4444-4444-8444-444444444444';
const TEST_ACCOUNT_ID = '55555555-5555-4555-8555-555555555555';
const TEST_PROPOSAL_ID = '66666666-6666-4666-8666-666666666666';
const TEST_CTX = { userId: TEST_USER_ID, organizationId: TEST_ORG_ID };

function makeNextRequest(
    path: string,
    options?: {
        method?: string;
        body?: string;
        headers?: Record<string, string>;
        sameOrigin?: boolean;
    },
): NextRequest {
    const url = `http://localhost:3000${path}`;
    const headers = new Headers(options?.headers);
    if (options?.sameOrigin) {
        headers.set('origin', 'http://localhost:3000');
        headers.set('sec-fetch-site', 'same-origin');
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

describe('sales and proposals API routes', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv('SESSION_SECRET', TEST_SESSION_SECRET);
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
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

    describe('sales alerts route (/api/sales/alerts)', () => {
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
    });
});
