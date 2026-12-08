import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as ask } from '../../app/api/assistant/route';
import { POST as analyzeAlert } from '../../app/api/sales/alerts/route';

const mocks = vi.hoisted(() => ({
    session: vi.fn(),
    permission: vi.fn(),
    metrics: vi.fn(),
    admin: vi.fn(),
    fetch: vi.fn(),
}));

vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('@/lib/operational-telemetry', () => import('../../lib/operational-telemetry'));
vi.mock('@/lib/external-ai-policy', () => import('../../lib/external-ai-policy'));
vi.mock('@/lib/assistant-summary', () => import('../../lib/assistant-summary'));
vi.mock('@/lib/server-authorization', () => ({ requirePermission: mocks.permission }));
vi.mock('@/services/DashboardService', () => ({ DashboardService: { getDashboardMetrics: mocks.metrics } }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }));
vi.mock('@/lib/commercial-read-scope', () => ({
    readCommercialScope: vi.fn(),
    readScopedOrderRows: vi.fn(),
}));

describe.each([
    { route: 'assistant', handler: ask, limit: 5000, operation: 'assistant.ask' },
    { route: 'sales alerts', handler: analyzeAlert, limit: 1500, operation: 'sales.alerts.refresh' },
])('$route request handling', ({ handler, limit, operation }) => {
    const post = (body: string) => handler(new NextRequest('http://localhost/api/test', { method: 'POST', body }));

    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        mocks.permission.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it.each([
        { input: 'malformed JSON', body: () => '{"question":', status: 400, error: 'Entrada inválida.' },
        { input: 'oversized JSON', body: (max: number) => JSON.stringify({ question: 'a'.repeat(max) }), status: 413, error: 'Entrada acima do limite.' },
    ])('returns $status for $input without accessing data or providers', async ({ body, status, error }) => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'assistant');
        vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', 'true');
        const info = vi.spyOn(console, 'info').mockImplementation(() => {});
        const failure = vi.spyOn(console, 'error').mockImplementation(() => {});

        const response = await post(body(limit));

        expect(response.status).toBe(status);
        expect(await response.json()).toMatchObject({ error });
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(requestId).toBeTruthy();
        expect(info).toHaveBeenCalledTimes(1);
        expect(JSON.parse(String(info.mock.calls[0][0]))).toMatchObject({
            operation, status, requestId, outcome: 'response',
        });
        expect(failure).not.toHaveBeenCalled();
        expect(mocks.metrics).not.toHaveBeenCalled();
        expect(mocks.admin).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('keeps the provider disabled by default before processing input', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', '');
        vi.spyOn(console, 'error').mockImplementation(() => {});

        expect((await post('{')).status).toBe(503);
        expect(mocks.metrics).not.toHaveBeenCalled();
        expect(mocks.admin).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
