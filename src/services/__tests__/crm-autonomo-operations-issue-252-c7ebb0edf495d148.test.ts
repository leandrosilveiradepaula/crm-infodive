import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as listAlerts, POST as analyzeAlert } from '../../app/api/sales/alerts/route';
import { POST as reconcile } from '../../app/api/sales/reconcile/route';

const mocks = vi.hoisted(() => ({
    session: vi.fn(),
    permission: vi.fn(),
    admin: vi.fn(),
    scope: vi.fn(),
    orders: vi.fn(),
    fetch: vi.fn(),
}));

vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('@/lib/server-authorization', () => ({ requirePermission: mocks.permission }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }));
vi.mock('@/lib/commercial-read-scope', () => ({
    readCommercialScope: mocks.scope,
    readScopedOrderRows: mocks.orders,
}));
vi.mock('@/lib/operational-telemetry', () => import('../../lib/operational-telemetry'));
vi.mock('@/lib/reconciliation-validation', () => import('../../lib/reconciliation-validation'));

const organizationId = '00000000-0000-4000-8000-000000000001';
const orderId = '00000000-0000-4000-8000-000000000002';
const post = (body: string) => new NextRequest('http://localhost/api/test', { method: 'POST', body });
const alertBody = JSON.stringify({ orderId, alertType: 'inatividade' });
const statementBody = JSON.stringify({ statementText: 'synthetic statement' });

function installments(data: unknown[]) {
    const query = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data, count: data.length, error: null }),
    };
    mocks.admin.mockReturnValue({ from: vi.fn().mockReturnValue(query) });
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ organizationId });
    mocks.permission.mockResolvedValue({ organizationId });
    vi.stubGlobal('fetch', mocks.fetch);
    vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', '');
    vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', '');
    vi.stubEnv('GEMINI_API_KEY', 'synthetic-test-key');
    vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

describe('sales provider and response boundaries', () => {
    it('keeps both providers disabled before input processing or data access', async () => {
        expect((await reconcile(post('{'))).status).toBe(503);
        const alert = await analyzeAlert(post('{'));
        expect(alert.status).toBe(503);
        expect(alert.headers.get('Cache-Control')).toBe('private, no-store');
        expect(mocks.admin).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('reports unauthenticated reads and denied writes without application failure telemetry', async () => {
        mocks.session.mockRejectedValue(new Error('Unauthorized: private fixture'));
        mocks.permission.mockRejectedValue(new Error('Forbidden: private fixture'));

        const response = await listAlerts();
        expect(response.status).toBe(401);
        expect(await response.text()).not.toContain('private fixture');
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(requestId).toBeTruthy();
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining(requestId!));
        expect((await reconcile(post(statementBody))).status).toBe(403);
        expect((await analyzeAlert(post(alertBody))).status).toBe(403);
        expect(console.error).not.toHaveBeenCalled();
        expect(mocks.admin).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('keeps unexpected alert read failures distinct from session denials', async () => {
        mocks.scope.mockRejectedValue(new Error('private fixture'));
        const response = await listAlerts();
        expect(response.status).toBe(500);
        expect(await response.text()).not.toContain('private fixture');
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"status":500'));
    });

    it.each([
        ['{', 400],
        ['null', 400],
        [JSON.stringify({ statementText: 'x'.repeat(100_001) }), 400],
        [JSON.stringify({ statementText: 'x', extra: 'é'.repeat(300_010) }), 413],
    ] as const)('rejects invalid reconciliation input %#', async (body, status) => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', 'true');
        const request = post(body);
        expect(request.headers.get('content-length')).toBeNull();
        const response = await reconcile(request);
        expect(response.status).toBe(status);
        expect(response.headers.get('X-CRM-Request-Id')).toBeTruthy();
        expect(mocks.admin).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('returns empty matches locally and accepts the full escaped statement length', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', 'true');
        installments([]);
        const response = await reconcile(post('{"statementText":"' + '\\u0061'.repeat(100_000) + '"}'));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ success: true, data: { matches: [] } });
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('sets a deadline for the single reconciliation request and keeps provider failures private', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', 'true');
        installments([{ id: orderId, sales_order: { organization_id: organizationId } }]);
        const deadline = new AbortController();
        const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
        mocks.fetch.mockImplementation((_url, options: RequestInit) => {
            if (options.signal !== deadline.signal) return Promise.reject(new Error('Missing deadline'));
            return new Promise<Response>((_, reject) => {
                deadline.signal.addEventListener('abort', () => reject(new Error('private provider fixture')), { once: true });
                deadline.abort();
            });
        });

        const response = await reconcile(post(statementBody));

        expect(timeout).toHaveBeenCalledWith(30_000);
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
        expect(mocks.fetch.mock.calls[0][0]).not.toContain('synthetic-test-key');
        expect(mocks.fetch.mock.calls[0][1]).toMatchObject({
            signal: deadline.signal, cache: 'no-store', redirect: 'error',
        });
        expect(response.status).toBe(500);
        expect(await response.text()).not.toContain('private provider fixture');
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"status":500'));
    });

    it.each([
        { orderId: '-'.repeat(36), alertType: 'inatividade' },
        { orderId, alertType: '' },
        { orderId, alertType: '   ' },
    ])('rejects invalid alert input before accessing orders or the provider', async (body) => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', 'true');
        expect((await analyzeAlert(post(JSON.stringify(body)))).status).toBe(400);
        expect(mocks.admin).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it.each([{ priority: ['high'], status: 503 }, { priority: 'high', status: 200 }])(
        'validates the actual provider priority type', async ({ priority, status }) => {
            vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', 'true');
            mocks.orders.mockResolvedValue([{ installments: [] }]);
            mocks.fetch.mockResolvedValue(Response.json({
                candidates: [{
                    finishReason: 'STOP',
                    content: { parts: [{ text: JSON.stringify({ analysis: 'A', suggestion: 'B', priority }) }] },
                }],
            }));

            const response = await analyzeAlert(post(alertBody));
            expect(response.status).toBe(status);
            expect(mocks.fetch).toHaveBeenCalledTimes(1);
            if (status === 200) {
                expect(await response.json()).toEqual({
                    success: true, data: { analysis: 'A', suggestion: 'B', priority: 'high', requiresReview: true },
                });
            } else {
                expect(await response.json()).toMatchObject({ success: false });
            }
        },
    );
});
