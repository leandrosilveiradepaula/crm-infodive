import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as company } from '../../app/api/gemini/parse-company/route';
import { POST as signature } from '../../app/api/gemini/parse-signature/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));

const routes = [
    { name: 'company', feature: 'company-extraction', operation: 'ai.company-extraction', post: company, field: 'text' },
    { name: 'signature', feature: 'signature-extraction', operation: 'ai.signature-extraction', post: signature, field: 'signature' },
] as const;
const request = (body: unknown) => new Request('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) });
const reply = () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"name":"Example"}' }] } }] });

describe.each(routes)('$name extraction input boundary', ({ feature, operation, post, field }) => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', feature);
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-key');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it.each([' ', '\n\t', '\u00a0\u2003'])('rejects whitespace-only input without a provider call', async value => {
        const response = await post(request({ [field]: value, image: null }));
        expect(response.status).toBe(400);
        expect(await response.json()).toHaveProperty('error');
        expect(mocks.fetch).not.toHaveBeenCalled();
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(requestId).toBeTruthy();
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`"operation":"${operation}"`));
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`"requestId":"${requestId}"`));
    });

    it('accepts meaningful text and an image accompanied by whitespace', async () => {
        mocks.fetch.mockResolvedValue(reply());
        const text = await post(request({ [field]: ' Example ', image: null }));
        expect(text.status).toBe(200);
        expect((await text.json()).data.name).toBe('Example');
        // Fetch response bodies are single-use; the second request needs its own response.
        mocks.fetch.mockResolvedValueOnce(reply());
        const image = await post(request({ [field]: ' \n ', image: 'data:image/png;base64,YWJj' }));
        expect(image.status).toBe(200);
        expect((await image.json()).data.name).toBe('Example');
        expect(mocks.fetch).toHaveBeenCalledTimes(2);
        const payload = JSON.parse(mocks.fetch.mock.calls[1][1].body);
        expect(payload.contents[0].parts).toContainEqual({ inlineData: { mimeType: 'image/png', data: 'YWJj' } });
    });

    it('continues to reject invalid fields and images before provider access', async () => {
        for (const body of [
            { [field]: false, image: null },
            { [field]: 'x'.repeat(50001), image: null },
            { [field]: 'Example', image: 'data:image/svg+xml;base64,YWJj' },
        ]) {
            expect((await post(request(body))).status).toBe(400);
        }
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('reports a provider failure without exposing the error and correlates it with telemetry', async () => {
        mocks.fetch.mockRejectedValueOnce(new Error('synthetic-private-provider-detail'));
        const response = await post(request({ [field]: 'Example', image: null }));
        const body = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(id).toBeTruthy();
        const logs = JSON.stringify(vi.mocked(console.error).mock.calls);
        expect(logs).toContain(operation);
        expect(logs).toContain(id);
        expect(body + logs).not.toContain('synthetic-private-provider-detail');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('retains authentication and disabled-by-default provider guards', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await post(request({ [field]: 'Example' }))).status).toBe(503);
        mocks.session.mockRejectedValueOnce(new Error('private session detail'));
        expect((await post(request({ [field]: 'Example' }))).status).toBe(401);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});

describe.each(routes)('$name extraction UTF-8 budget', ({ feature, operation, post, field }) => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', feature);
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-key');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('rejects text exceeding the provider byte budget as a client error before provider access', async () => {
        const response = await post(request({ [field]: '😀'.repeat(20000), image: null }));
        expect(response.status).toBe(413);
        expect(await response.json()).toEqual({ error: 'Entrada acima do limite.' });
        const id = response.headers.get('X-CRM-Request-Id');
        expect(id).toBeTruthy();
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`"operation":"${operation}"`));
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`"requestId":"${id}"`));
        expect(mocks.fetch).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    });

    it('omits whitespace-only text when a valid image is provided', async () => {
        mocks.fetch.mockResolvedValueOnce(reply());
        const response = await post(request({ [field]: '\u3000'.repeat(20000), image: 'data:image/png;base64,YWJj' }));
        expect(response.status).toBe(200);
        expect((await response.json()).data.name).toBe('Example');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
        const parts = JSON.parse(mocks.fetch.mock.calls[0][1].body).contents[0].parts;
        expect(parts).toContainEqual({ inlineData: { mimeType: 'image/png', data: 'YWJj' } });
        expect(parts.some((part: { text?: string }) => part.text?.includes('\u3000'))).toBe(false);
    });
});
