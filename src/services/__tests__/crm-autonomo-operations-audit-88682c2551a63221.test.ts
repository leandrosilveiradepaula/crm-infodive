import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/api/gemini/proposal/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('@/lib/operational-telemetry', () => import('../../lib/operational-telemetry'));

const deal = '11111111-1111-4111-8111-111111111111';
const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const product = { name: 'Servidor', quantity: 1, optional: false };
const receipt = { success: true, id: deal, count: 1, products: [product] };
const request = () => new Request('http://localhost/api/gemini/proposal', {
    method: 'POST', body: JSON.stringify({ dealId: deal }),
});

describe('proposal context RPC receipt', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: deal, organizationId: org });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'proposal-content');
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-key');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

    it.each([
        null,
        { ...receipt, success: false },
        { ...receipt, id: org },
        { ...receipt, count: 2 },
        { ...receipt, products: null },
        { ...receipt, products: [null] },
        { ...receipt, count: 101, products: Array(101).fill(product) },
    ])('reports an invalid receipt as an outage, without sending context to the provider', async data => {
        mocks.rpc.mockResolvedValueOnce({ data, error: null });
        const response = await POST(request());
        const text = await response.text();
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(503);
        expect(requestId).toBeTruthy();
        const events = vi.mocked(console.error).mock.calls.map(([line]) => JSON.parse(String(line)));
        expect(events).toContainEqual(expect.objectContaining({ operation: 'ai.proposal-content', status: 503, requestId, outcome: 'response' }));
        expect(text + JSON.stringify(events)).not.toContain('Servidor');
        expect(text + JSON.stringify(events)).not.toContain('synthetic-key');
        expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('crm_proposal_ai_context', { p_org: org, p_actor: deal, p_deal: deal });
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('preserves confirmed denials, context limits, and incomplete or empty deals as client failures', async () => {
        for (const result of [
            { data: null, error: { code: '42501' } },
            { data: null, error: { code: 'P0001', message: 'CRM_AI_CONTEXT_LIMIT' } },
            { data: { ...receipt, count: 0, products: [] }, error: null },
            { data: { ...receipt, products: [{ ...product, name: '' }] }, error: null },
        ]) {
            mocks.rpc.mockResolvedValueOnce(result);
            expect((await POST(request())).status).toBe(422);
        }
        expect(mocks.fetch).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    });

    it('returns the existing reviewed draft for a valid scoped receipt', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: receipt, error: null });
        mocks.fetch.mockResolvedValueOnce(Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
            { text: JSON.stringify({ summary: 'Rascunho', objectives: [{ title: 'Objetivo', description: 'Descrição' }] }) },
        ] } }] }));
        const response = await POST(request());
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ summary: 'Rascunho', source: 'external_draft', requiresReview: true,
            objectives: [{ number: '01', title: 'Objetivo', description: 'Descrição' }] });
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('retains session and disabled-by-default provider guards', async () => {
        mocks.session.mockRejectedValueOnce(new Error('private session'));
        expect((await POST(request())).status).toBe(401);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await POST(request())).status).toBe(503);
        expect(mocks.rpc).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
