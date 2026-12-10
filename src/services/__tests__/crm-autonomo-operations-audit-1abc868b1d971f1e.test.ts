import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/api/customers/import/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));

const request = (body = JSON.stringify({ fileName: 'fixture.csv', fileContent: 'sample', contentType: 'text/csv' })) =>
    new Request('http://localhost/api/customers/import', { method: 'POST', body });
const providerReply = (mappedData: unknown[]) => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
        mappedData, stats: { totalDetected: mappedData.length, confidenceScore: 0.9, extra: 'ignore' }, extra: 'ignore',
    }) }] } }],
});
const account = { name: 'Empresa Exemplo', cnpj: '12345678000190' };

describe('customer import provider response boundary', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'actor', organizationId: 'org' });
        vi.stubGlobal('fetch', mocks.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', 'customer-import');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-key');
        vi.stubEnv('CRM_GEMINI_MODEL', 'gemini-test');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('returns only requested import fields, preserving valid contacts and stats', async () => {
        mocks.fetch.mockResolvedValueOnce(providerReply([{
            ...account, city: 'São Paulo', state: 'SP', status: 'Inativo', payment_terms: 'unexpected', tags: ['unexpected'],
            contacts: [{ name: 'Contato', email: 'contact@example.test', mobile_phone: '123', role: 'Compras', is_primary: true, landline_phone: 'unexpected' }],
        }]));
        const response = await POST(request());
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            mappedData: [{ ...account, city: 'São Paulo', state: 'SP', contacts: [{
                name: 'Contato', email: 'contact@example.test', mobile_phone: '123', role: 'Compras', is_primary: true,
            }] }],
            stats: { totalDetected: 1, confidenceScore: 0.9 },
        });
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
        expect(response.headers.get('X-CRM-Request-Id')).toBeTruthy();
    });

    it.each([
        { ...account, contacts: {} },
        { ...account, contacts: [null] },
        { ...account, contacts: [{ name: 'Contato', email: {} }] },
        { ...account, contacts: [{ name: 'Contato', is_primary: 'true' }] },
        { ...account, city: { private: 'fixture' } },
        { ...account, zip: 12345 },
    ])('rejects malformed provider records before returning a preview', async (row) => {
        mocks.fetch.mockResolvedValueOnce(providerReply([row]));
        const response = await POST(request());
        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error: 'Falha ao processar os dados com IA' });
        const id = response.headers.get('X-CRM-Request-Id');
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"requestId":"' + id + '"'));
        expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('private');
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
    });

    it('accepts an empty import and absent or null contacts without creating a provider-side action', async () => {
        mocks.fetch.mockResolvedValueOnce(providerReply([])).mockResolvedValueOnce(providerReply([{ ...account, contacts: null }]));
        expect(await (await POST(request())).json()).toEqual({ mappedData: [], stats: { totalDetected: 0, confidenceScore: 0.9 } });
        expect(await (await POST(request())).json()).toEqual({ mappedData: [account], stats: { totalDetected: 1, confidenceScore: 0.9 } });
        expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });

    it('keeps external processing disabled by default and enforces authentication', async () => {
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES', '');
        expect((await POST(request())).status).toBe(503);
        mocks.session.mockRejectedValueOnce(new Error('private session'));
        expect((await POST(request())).status).toBe(401);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it.each(['rejection', 'http error'] as const)('reports a sanitized provider %s with correlated failure telemetry', async (failure) => {
        const privateMarker = 'synthetic-private-provider-detail';
        if (failure === 'rejection') mocks.fetch.mockRejectedValueOnce(new Error(privateMarker));
        else mocks.fetch.mockResolvedValueOnce(new Response(privateMarker, { status: 503 }));

        const response = await POST(request());
        const body = await response.text();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(500);
        expect(JSON.parse(body)).toEqual({ error: 'Erro ao importar clientes' });
        expect(id).toBeTruthy();
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
        const logs = vi.mocked(console.error).mock.calls.map(([entry]) => String(entry));
        const event = logs.map(entry => { try { return JSON.parse(entry); } catch { return null; } })
            .find(entry => entry?.event === 'crm.api');
        expect(event).toMatchObject({ operation: 'ai.customer-import', requestId: id, status: 500, outcome: 'response' });
        expect(body + logs.join(' ')).not.toContain(privateMarker);
        expect(body + logs.join(' ')).not.toContain('synthetic-key');
    });

    it('rejects malformed and oversized input before calling the provider', async () => {
        expect((await POST(request('{'))).status).toBe(400);
        expect((await POST(request(JSON.stringify({ fileContent: 'x'.repeat(300000) })))).status).toBe(413);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
