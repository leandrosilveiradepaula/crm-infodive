import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/api/gemini/extract/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));

const request = () => new Request('http://localhost/api/gemini/extract', {
    method: 'POST', body: JSON.stringify({ imageData: 'YWJj', mimeType: 'image/png' }),
});
const reply = (rows: unknown[]) => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(rows) }] } }],
});
const product = { name: 'Servidor', sku: 'S-1', quantity: 2, unit_price: 10, total: 20 };

describe('product extraction response projection', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'product-extraction');
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-key');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('returns only requested fields while preserving the reviewed product values and optional fields', async () => {
        mocks.fetch.mockResolvedValueOnce(reply([
            { ...product, category: 'Hardware', subcategory: 'Servidor', extra: { detail: 'synthetic-private-detail' } },
            { ...product, sku: null, category: null, unrequested: 'synthetic-private-detail' },
            { name: 'Infraestrutura' }, {},
        ]));
        const response = await POST(request());
        const body = await response.text();
        expect(response.status).toBe(200);
        expect(JSON.parse(body)).toEqual({
            products: [
                { ...product, category: 'Hardware', subcategory: 'Servidor' },
                { ...product, sku: null, category: null },
            ],
            source: 'external_draft', requiresReview: true,
        });
        expect(body).not.toContain('synthetic-private-detail');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it.each([
        { category: { detail: 'synthetic-private-detail' } },
        { subcategory: ['synthetic-private-detail'] },
        { category: 'x'.repeat(2001) },
        { subcategory: 'x'.repeat(2001) },
    ])('rejects malformed optional product fields without returning a partial result', async invalid => {
        mocks.fetch.mockResolvedValueOnce(reply([product, { ...product, ...invalid }]));
        const response = await POST(request());
        const body = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(JSON.parse(body)).toEqual({ error: 'Erro ao processar imagem' });
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`"requestId":"${id}"`));
        expect(body + JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('synthetic-private-detail');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('keeps the provider disabled by default and authenticates first', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await POST(request())).status).toBe(503);
        mocks.session.mockRejectedValueOnce(new Error('synthetic-private-session'));
        expect((await POST(request())).status).toBe(401);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
