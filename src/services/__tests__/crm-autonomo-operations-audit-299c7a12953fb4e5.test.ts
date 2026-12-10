import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as specs } from '../../app/api/gemini/specs/route';
import { GET as models } from '../../app/api/gemini/models/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));

const request = (body: unknown) => new Request('http://localhost/api/test', {
    method: 'POST', body: JSON.stringify(body),
});
const generated = (value: unknown) => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }],
});

describe('provider boundaries for hardware specifications and model listing', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'hardware-specs,model-list');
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

    it('returns a local empty result for an empty product list without invoking the provider', async () => {
        const response = await specs(request({ products: [] }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ specs: [], requiresReview: true });
        expect(mocks.fetch).not.toHaveBeenCalled();
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"operation":"ai.hardware-specs"'));
    });

    it.each([
        {}, { products: null }, { products: [{ name: 1 }] },
        { products: [{ name: 'Produto', description: false }] },
        { products: Array.from({ length: 101 }, () => ({ name: 'Produto' })) },
    ])('returns a client error for invalid products without invoking the provider', async input => {
        const response = await specs(request(input));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: 'Produtos inválidos.' });
        expect(mocks.fetch).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    });

    it('still makes one provider request for valid products and returns reviewed projected specs', async () => {
        mocks.fetch.mockResolvedValueOnce(generated([{ label: 'RAM', value: '16 GB', extra: 'ignored' }]));
        const response = await specs(request({ products: [{ name: 'Servidor', description: '16 GB' }] }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ specs: [{ label: 'RAM', value: '16 GB' }], requiresReview: true });
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it.each([
        { models: null }, { models: [null] },
        { models: [{ name: 'models/test', supportedGenerationMethods: 'generateContent' }] },
        { models: [{ name: 'models/test', supportedGenerationMethods: ['generateContent'], description: { detail: 'synthetic-private-detail' } }] },
        { models: [{ name: 'models/test', supportedGenerationMethods: ['generateContent'], inputTokenLimit: '4096' }] },
    ])('rejects a malformed model list without disclosing upstream details', async body => {
        mocks.fetch.mockResolvedValueOnce(Response.json(body));
        const response = await models(request({}));
        const text = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(JSON.parse(text)).toEqual({ error: 'Não foi possível carregar os modelos de IA.' });
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`"requestId":"${id}"`));
        expect(text + JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('synthetic-private-detail');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('returns valid model metadata, filters non-generation models, and permits an empty list', async () => {
        const model = { name: 'models/example', displayName: 'Example', description: 'Example model',
            supportedGenerationMethods: ['generateContent'], inputTokenLimit: 4096, outputTokenLimit: 1024 };
        mocks.fetch.mockResolvedValueOnce(Response.json({ models: [
            { ...model, extra: 'ignored' }, { name: 'models/other', supportedGenerationMethods: ['embedContent'] },
        ] }));
        let response = await models(request({}));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ total: 1, allModels: 2, models: [model] });
        mocks.fetch.mockResolvedValueOnce(Response.json({ models: [] }));
        response = await models(request({}));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ total: 0, allModels: 0, models: [] });
        mocks.fetch.mockResolvedValueOnce(Response.json({}));
        response = await models(request({}));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ total: 0, allModels: 0, models: [] });
        expect(mocks.fetch).toHaveBeenCalledTimes(3);
    });

    it('keeps authentication and opt-in ahead of both local and remote work', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await specs(request({ products: [] }))).status).toBe(503);
        expect((await models(request({}))).status).toBe(503);
        mocks.session.mockRejectedValue(new Error('synthetic-private-session'));
        expect((await specs(request({ products: [] }))).status).toBe(401);
        expect((await models(request({}))).status).toBe(401);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});

describe('provider failure response and telemetry', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'hardware-specs,model-list');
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
        { handler: () => specs(request({ products: [{ name: 'Servidor' }] })), operation: 'ai.hardware-specs', error: 'Não foi possível processar as especificações.' },
        { handler: () => models(request({})), operation: 'ai.model-list', error: 'Não foi possível carregar os modelos de IA.' },
    ])('returns a private failure with correlated telemetry for $operation', async ({ handler, operation, error }) => {
        mocks.fetch.mockRejectedValueOnce(new Error('synthetic-provider-private-detail'));
        const response = await handler();
        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error });
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(requestId).toBeTruthy();
        const logs = vi.mocked(console.error).mock.calls.map(([value]) => String(value));
        const event = logs.map(value => { try { return JSON.parse(value); } catch { return null; } })
            .find(value => value?.operation === operation);
        expect(event).toMatchObject({ event: 'crm.api', operation, requestId, status: 500, outcome: 'response' });
        expect(logs.join(' ')).not.toContain('synthetic-provider-private-detail');
        expect(logs.join(' ')).not.toContain('synthetic-key');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });
});
