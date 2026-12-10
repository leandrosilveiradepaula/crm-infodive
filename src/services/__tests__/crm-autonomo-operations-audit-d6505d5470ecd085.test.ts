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
const product = (name: string) => ({ sku: 'SKU-1', name, quantity: 2, unit_price: 10, total: 20 });

describe('product import heading detection', () => {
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

    it('retains complete products containing heading phrases while discarding known complete headings and empty rows', async () => {
        const products = [
            product('Serviço de infraestrutura de rede'),
            product('Configuração por servidor físico'),
            product('Especificação unitária do equipamento'),
            product('Licença com valor total de instalação'),
            product('Relatório total venda mensal'),
        ];
        mocks.fetch.mockResolvedValueOnce(providerReply([
            products[0], product(' Infraestrutura de Hardware '), products[1],
            product('CONFIGURAÇÃO POR SERVIDOR'), products[2], product('Especificação unitária'),
            products[3], product('Valor Total'), products[4], product('Total venda'), {},
        ]));
        const response = await POST(request());
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ products, source: 'external_draft', requiresReview: true });
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('rejects an incomplete product containing a heading phrase instead of silently returning a partial import', async () => {
        mocks.fetch.mockResolvedValueOnce(providerReply([
            product('Produto válido'),
            { ...product('Serviço de infraestrutura'), unit_price: 'synthetic-private-value' },
        ]));
        const response = await POST(request());
        const body = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(JSON.parse(body)).toEqual({ error: 'Erro ao processar imagem' });
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"requestId":"' + id + '"'));
        expect(body + JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('synthetic-private-value');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('keeps the provider disabled by default and authenticates before attempting extraction', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await POST(request())).status).toBe(503);
        mocks.session.mockRejectedValueOnce(new Error('synthetic-private-session'));
        expect((await POST(request())).status).toBe(401);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
