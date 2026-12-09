import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callDomainApi, callDomainFormApi, RpcClientError } from '../src/api-clients/rpc-client';
import { CRM_ERRORS } from '@crm/back/contracts/api-rpc';

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());

describe.each(['json', 'form'] as const)('RPC client %s', (format) => {
    function call() {
        if (format === 'json') return callDomainApi('/api/crm/synthetic', 'save', ['synthetic']);
        const form = new FormData();
        form.set('note', 'Synthetic note');
        form.set('__op', 'forbidden-overwrite');
        return callDomainFormApi('/api/crm/synthetic', 'save', ['synthetic'], form);
    }

    it('returns data only for a confirmed HTTP and envelope success', async () => {
        fetchMock.mockResolvedValue(Response.json({ ok: true, data: { id: 'synthetic' } }));
        await expect(call()).resolves.toEqual({ id: 'synthetic' });
        const [endpoint, init] = fetchMock.mock.calls[0];
        expect(endpoint).toBe('/api/crm/synthetic');
        expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin' });
        if (format === 'json') {
            expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
            expect(JSON.parse(String(init?.body))).toEqual({ op: 'save', args: ['synthetic'] });
        } else {
            const form = init?.body as FormData;
            expect(form.get('__op')).toBe('save');
            expect(form.get('__args')).toBe('["synthetic"]');
            expect(form.get('note')).toBe('Synthetic note');
            expect(init?.headers).toBeUndefined();
        }
    });

    it.each([200, 409])('exposes server code/message to the component and rejects logical/HTTP errors (%i)', async (status) => {
        fetchMock.mockResolvedValue(Response.json({ ok: false, error: { code: 'CRM_CONFLICT', message: 'Registro alterado.' } }, { status }));
        const error = await call().catch((reason: unknown) => reason);
        expect(error).toBeInstanceOf(RpcClientError);
        expect(error).toMatchObject({ code: 'CRM_CONFLICT', message: 'Registro alterado.', status: 409 });
    });

    it.each([{}, null, { data: 'unconfirmed' }, { ok: true }, { ok: false, error: 'old malformed envelope' },
        { ok: false, error: { code: 'UNKNOWN', message: 'untrusted' } }])('rejects malformed envelopes without false success: %j', async (payload) => {
        fetchMock.mockResolvedValue(Response.json(payload));
        await expect(call()).rejects.toMatchObject({ code: 'CRM_INTERNAL', message: CRM_ERRORS.CRM_INTERNAL.message });
    });

    it('rejects invalid JSON and an HTTP failure carrying a success envelope', async () => {
        fetchMock.mockResolvedValueOnce(new Response('<html>failure</html>', { status: 502 }));
        await expect(call()).rejects.toMatchObject({ code: 'CRM_INTERNAL' });
        fetchMock.mockResolvedValueOnce(Response.json({ ok: true, data: 'false success' }, { status: 500 }));
        await expect(call()).rejects.toMatchObject({ code: 'CRM_INTERNAL' });
    });

    it('reports network failure without exposing fetch exception details', async () => {
        fetchMock.mockRejectedValue(new Error('Synthetic private connection detail'));
        await expect(call()).rejects.toMatchObject({ code: 'CRM_INTERNAL', message: 'Não foi possível conectar ao CRM. Tente novamente.' });
    });

    it('sends a caller-retained Idempotency-Key on retries and exposes conflicts/rate limits', async () => {
        function retry() {
            const options = { idempotencyKey: 'synthetic-stable-key' };
            return format === 'json' ? callDomainApi('/api/crm/synthetic', 'save', [], options)
                : callDomainFormApi('/api/crm/synthetic', 'save', [], new FormData(), options);
        }
        for (const code of ['CRM_CONFLICT', 'CRM_RATE_LIMITED'] as const) {
            fetchMock.mockResolvedValue(Response.json({ ok: false, error: { code, message: CRM_ERRORS[code].message } }, { status: CRM_ERRORS[code].status }));
            await expect(retry()).rejects.toMatchObject({ code, status: CRM_ERRORS[code].status });
        }
        for (const [, init] of fetchMock.mock.calls) {
            expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('synthetic-stable-key');
        }
    });
});
