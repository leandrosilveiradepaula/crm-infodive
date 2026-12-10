import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as analyze } from '../../app/api/gemini/analyze-deal/route';
import { POST as proposal } from '../../app/api/gemini/proposal/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('@/lib/operational-telemetry', () => import('../../lib/operational-telemetry'));

const dealId = '11111111-1111-4111-8111-111111111111';
const orgId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const request = () => new Request('http://localhost/api/test', {
    method: 'POST', body: JSON.stringify({ dealId }),
});
const providerReply = (value: unknown) => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }],
});

const routes = [
    { name: 'analysis', post: analyze, operation: 'ai.deal-analysis', rpc: 'crm_deal_analysis_snapshot', status: 500 },
    { name: 'proposal', post: proposal, operation: 'ai.proposal-content', rpc: 'crm_proposal_ai_context', status: 503 },
] as const;

describe('commercial AI context failures', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: dealId, organizationId: orgId });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', 'true');
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'proposal-content');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-key');
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

    it.each(routes)('$name reports an infrastructure failure without leaking it or calling the provider', async route => {
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '08006', message: 'synthetic-private-db-detail' } });
        const response = await route.post(request());
        const text = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        const logs = JSON.stringify(vi.mocked(console.error).mock.calls);
        expect(response.status).toBe(route.status);
        expect(id).toBeTruthy();
        expect(logs).toContain(`\\"operation\\":\\"${route.operation}\\"`);
        expect(logs).toContain(`\\"requestId\\":\\"${id}\\"`);
        expect(logs).toContain(`\\"status\\":${route.status}`);
        expect(text + logs).not.toContain('synthetic-private-db-detail');
        expect(text + logs).not.toContain('synthetic-key');
        expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(route.rpc, { p_org: orgId, p_actor: dealId, p_deal: dealId });
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it.each(routes)('$name preserves the scoped denial and never calls the provider', async route => {
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'CRM_DEAL_DENIED' } });
        const response = await route.post(request());
        expect(response.status).toBe(route.name === 'analysis' ? 404 : 422);
        expect(mocks.fetch).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    });

    it('keeps the explicit proposal context limit and empty product list as client failures', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'CRM_AI_CONTEXT_LIMIT' } });
        expect((await proposal(request())).status).toBe(422);
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, id: dealId, count: 0, products: [] }, error: null });
        expect((await proposal(request())).status).toBe(422);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('rejects malformed proposal UUIDs locally instead of misclassifying a database cast error', async () => {
        const response = await proposal(new Request('http://localhost/api/test', {
            method: 'POST', body: JSON.stringify({ dealId: '-'.repeat(36) }),
        }));
        expect(response.status).toBe(400);
        expect(mocks.rpc).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('treats an invalid analysis snapshot as a server failure before any provider or commit', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { id: dealId, snapshot: {}, token: null }, error: null });
        const response = await analyze(request());
        expect(response.status).toBe(500);
        expect(mocks.rpc).toHaveBeenCalledTimes(1);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('retains the confirmed analysis commit and proposal draft behavior', async () => {
        const diagnosis = { status: 'healthy', healthScore: 80, trend: 'stable', riskFactors: [], insights: [], recommendations: [], nextSteps: [] };
        mocks.rpc.mockResolvedValueOnce({ data: { id: dealId, snapshot: { value: 1 }, token: 'snapshot-token' }, error: null })
            .mockResolvedValueOnce({ data: { success: true, id: dealId }, error: null });
        mocks.fetch.mockResolvedValueOnce(providerReply(diagnosis));
        const analysis = await analyze(request());
        expect(analysis.status).toBe(200);
        expect(await analysis.json()).toEqual(diagnosis);
        expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'crm_commit_deal_analysis', {
            p_org: orgId, p_actor: dealId, p_deal: dealId, p_token: 'snapshot-token', p_result: diagnosis,
        });
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, id: dealId, count: 1, products: [{ name: 'Produto', quantity: 1, optional: false }] }, error: null });
        mocks.fetch.mockResolvedValueOnce(providerReply({ summary: 'Rascunho', objectives: [] }));
        const draft = await proposal(request());
        expect(draft.status).toBe(200);
        expect(await draft.json()).toMatchObject({ summary: 'Rascunho', source: 'external_draft', requiresReview: true });
        expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });

    it.each(routes)('$name still checks authentication and external opt-in before accessing context', async route => {
        mocks.session.mockRejectedValueOnce(new Error('private session'));
        expect((await route.post(request())).status).toBe(401);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', 'false');
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await route.post(request())).status).toBe(503);
        expect(mocks.rpc).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});

describe('analysis commit outcomes', () => {
    const diagnosis = { status: 'healthy', healthScore: 80, trend: 'stable', riskFactors: [], insights: [], recommendations: [], nextSteps: [] };
    const snapshot = { id: dealId, snapshot: { value: 1 }, token: 'snapshot-token' };

    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: dealId, organizationId: orgId });
        mocks.rpc.mockResolvedValueOnce({ data: snapshot, error: null });
        mocks.fetch.mockResolvedValueOnce(providerReply(diagnosis));
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS', 'true');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-key');
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

    it.each([
        { data: null, error: { code: '08006', message: 'private-commit-failure' } },
        { data: null, error: null },
        { data: { success: true, id: orgId }, error: null },
    ])('reports an unconfirmed commit as a server failure without claiming it was not saved', async result => {
        mocks.rpc.mockResolvedValueOnce(result);
        const response = await analyze(request());
        const text = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        const logs = JSON.stringify(vi.mocked(console.error).mock.calls);
        expect(response.status).toBe(500);
        expect(text).not.toContain('não foi gravada');
        expect(text + logs).not.toContain('private-commit-failure');
        expect(text + logs).not.toContain('synthetic-key');
        expect(id).toBeTruthy();
        expect(logs).toContain(`\\"requestId\\":\\"${id}\\"`);
        expect(logs).toContain('\\"operation\\":\\"ai.deal-analysis\\"');
        expect(logs).toContain('\\"status\\":500');
        expect(mocks.rpc).toHaveBeenCalledTimes(2);
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it.each([
        { code: 'P0001', message: 'CRM_ANALYSIS_STALE' },
        { code: 'P0001', message: 'CRM_DEAL_DENIED' },
        { code: '42501', message: 'CRM_DEAL_DENIED' },
    ])('keeps a confirmed stale or denied commit as a conflict', async error => {
        mocks.rpc.mockResolvedValueOnce({ data: null, error });
        const response = await analyze(request());
        expect(response.status).toBe(409);
        expect(await response.text()).toContain('não foi gravada');
        expect(console.error).not.toHaveBeenCalled();
        expect(mocks.rpc).toHaveBeenCalledTimes(2);
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });
});
