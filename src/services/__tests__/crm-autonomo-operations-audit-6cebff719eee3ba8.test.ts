import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as parseCompany } from '../../app/api/gemini/parse-company/route';
import { POST as parseSignature } from '../../app/api/gemini/parse-signature/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));

const companyFields = ['name', 'cnpj', 'ie', 'zip', 'street', 'number', 'complement', 'neighborhood', 'city', 'state', 'email', 'phone', 'website'];
const signatureFields = ['name', 'email', 'mobile_phone', 'landline_phone', 'whatsapp', 'role', 'company', 'address', 'linkedin', 'website'];
const routes = [
    { name: 'company', feature: 'company-extraction', operation: 'ai.company-extraction', post: parseCompany,
        input: { text: 'Dados de empresa', image: null }, fields: companyFields, empty: '', field: 'cnpj' },
    { name: 'signature', feature: 'signature-extraction', operation: 'ai.signature-extraction', post: parseSignature,
        input: { signature: 'Dados de contato', image: null }, fields: signatureFields, empty: null, field: 'email' },
] as const;
const request = (body: unknown) => new Request('http://localhost/api/gemini/extract', {
    method: 'POST', body: JSON.stringify(body),
});
const providerReply = (value: unknown) => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }],
});

describe.each(routes)('$name extraction provider boundary', ({ feature, operation, post, input, fields, empty, field }) => {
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

    it.each([123, false, ['synthetic-private'], { detail: 'synthetic-private' }, 'x'.repeat(1001)])(
        'rejects malformed or oversized known fields rather than silently discarding or truncating them', async value => {
            mocks.fetch.mockResolvedValueOnce(providerReply({ name: 'Exemplo', [field]: value }));
            const response = await post(request(input));
            const body = await response.text();
            const id = response.headers.get('X-CRM-Request-Id');
            expect(response.status).toBe(500);
            expect(JSON.parse(body)).toEqual({ error: 'Falha ao processar resposta da IA' });
            expect(id).toBeTruthy();
            const logs = vi.mocked(console.error).mock.calls.map(([entry]) => String(entry));
            const event = logs.map(entry => { try { return JSON.parse(entry); } catch { return null; } })
                .find(entry => entry?.event === 'crm.api');
            expect(event).toMatchObject({ operation, requestId: id, status: 500, outcome: 'response' });
            expect(body + logs.join(' ')).not.toContain('synthetic-private');
            expect(body + logs.join(' ')).not.toContain('synthetic-key');
            expect(mocks.fetch).toHaveBeenCalledTimes(1);
        },
    );

    it('returns valid fields without truncation, omits unrequested provider fields, and preserves missing values', async () => {
        mocks.fetch.mockResolvedValueOnce(providerReply({ name: 'x'.repeat(1000), [field]: null, extra: 'ignored' }));
        const response = await post(request(input));
        const expected = Object.fromEntries(fields.map(key => [key, key === 'name' ? 'x'.repeat(1000) : empty]));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual(feature === 'signature-extraction' ? { data: expected, requiresReview: true } : { data: expected });
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('allows an empty extraction as a no-op for review', async () => {
        mocks.fetch.mockResolvedValueOnce(providerReply({}));
        const response = await post(request(input));
        expect(response.status).toBe(200);
        const result = await response.json();
        expect(result.data).toEqual(Object.fromEntries(fields.map(key => [key, empty])));
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('keeps external processing disabled by default and checks the session first', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await post(request(input))).status).toBe(503);
        mocks.session.mockRejectedValueOnce(new Error('synthetic-private-session'));
        expect((await post(request(input))).status).toBe(401);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it('returns a sanitized correlated failure when the provider fails', async () => {
        mocks.fetch.mockRejectedValueOnce(new Error('synthetic-private-provider'));
        const response = await post(request(input));
        const body = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"requestId":"' + id + '"'));
        expect(body + JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('synthetic-private-provider');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });
});

describe.each(routes)('$name extraction telemetry on local rejection', ({ feature, operation, post }) => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', feature);
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('returns the original client error with a distinct correlated event and no provider request', async () => {
        const first = await post(request({}));
        const second = await post(request({}));
        expect(first.status).toBe(400);
        expect(second.status).toBe(400);
        const firstId = first.headers.get('X-CRM-Request-Id');
        const secondId = second.headers.get('X-CRM-Request-Id');
        expect(firstId).toBeTruthy();
        expect(secondId).toBeTruthy();
        expect(secondId).not.toBe(firstId);
        const events = vi.mocked(console.info).mock.calls.map(([entry]) => JSON.parse(String(entry)));
        expect(events).toEqual([
            expect.objectContaining({ event: 'crm.api', operation, requestId: firstId, status: 400, outcome: 'response' }),
            expect.objectContaining({ event: 'crm.api', operation, requestId: secondId, status: 400, outcome: 'response' }),
        ]);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
