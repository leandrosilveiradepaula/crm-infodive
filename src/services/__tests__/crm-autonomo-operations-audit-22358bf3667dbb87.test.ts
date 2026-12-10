import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/api/gemini/extract/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));

const request = () => new Request('http://localhost/api/gemini/extract', {
    method: 'POST', body: JSON.stringify({ imageData: 'YWJj', mimeType: 'image/png' }),
});
const providerReply = (products: unknown[]) => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(products) }] } }],
});
const product = { sku: 'SKU-1', name: 'Produto', quantity: 2, unit_price: 10, total: 20 };

describe('product extraction provider boundary', () => {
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

    it.each([
        { name: '', sku: '', quantity: 0, unit_price: 10, total: 0 },
        { name: '', sku: '', quantity: 0, unit_price: 0, total: 20 },
        { ...product, sku: { private: 'synthetic-provider-detail' } },
        { ...product, sku: 'x'.repeat(2001) },
    ])('rejects an incomplete or malformed row instead of returning a successful partial import', async (invalid) => {
        mocks.fetch.mockResolvedValueOnce(providerReply([product, invalid]));
        const response = await POST(request());
        const body = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(JSON.parse(body)).toEqual({ error: 'Erro ao processar imagem' });
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"requestId":"' + id + '"'));
        expect(body + JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('synthetic-provider-detail');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('retains valid products while ignoring known headings and genuinely empty rows', async () => {
        mocks.fetch.mockResolvedValueOnce(providerReply([
            product, { ...product, name: 'Valor total' }, {},
            { name: '', sku: '', quantity: 0, unit_price: 0, total: 0 },
            { ...product, sku: null },
        ]));
        const response = await POST(request());
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            products: [product, { ...product, sku: null }], source: 'external_draft', requiresReview: true,
        });
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('returns a correlated generic failure when the provider rejects without leaking its error', async () => {
        mocks.fetch.mockRejectedValueOnce(new Error('synthetic-private-provider-error'));
        const response = await POST(request());
        const body = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(JSON.parse(body)).toEqual({ error: 'Erro ao processar imagem' });
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"requestId":"' + id + '"'));
        expect(body + JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('synthetic-private-provider-error');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('does not call the provider when disabled or unauthenticated', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await POST(request())).status).toBe(503);
        mocks.session.mockRejectedValueOnce(new Error('private session'));
        expect((await POST(request())).status).toBe(401);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
