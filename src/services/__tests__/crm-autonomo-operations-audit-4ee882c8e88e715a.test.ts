import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('@/lib/operational-telemetry', () => import('../../lib/operational-telemetry'));
import { POST } from '../../app/api/proposals/sign/route';
import { observeApi } from '../../lib/operational-telemetry';

const payload = {
    token: 'synthetic-public-token', signatureData: 'data:image/png;base64,YWJj',
    signatureType: 'draw', signerName: 'Synthetic User', signerEmail: 'qa@example.invalid', agreedToTerms: true,
};
const signatureId = '11111111-1111-4111-8111-111111111111';
const certificateHash = 'a'.repeat(64);
const request = (body: unknown) => new Request('http://localhost/api/proposals/sign', {
    method: 'POST', body: JSON.stringify(body),
}) as NextRequest;

describe('public proposal signature transport and receipt', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn());
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    it('enforces the existing byte limit on streamed bodies even with a false length', async () => {
        const cancel = vi.fn();
        let reads = 0;
        const body = new ReadableStream<Uint8Array>({
            pull(controller) {
                reads++;
                controller.enqueue(new Uint8Array(reads === 1 ? 4200000 : 1));
            },
            cancel,
        });
        const req = new Request('http://localhost/api/proposals/sign', {
            method: 'POST', headers: { 'Content-Length': '1' }, body, duplex: 'half',
        } as RequestInit) as NextRequest;
        const res = await POST(req);
        expect(res.status).toBe(400);
        expect(cancel).toHaveBeenCalledOnce();
        expect(mocks.rpc).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('rejects missing consent, malformed UTF-8 and declared oversize without touching the database', async () => {
        expect((await POST(request({ ...payload, agreedToTerms: false }))).status).toBe(400);
        const invalidUtf8 = new Request('http://localhost/api/proposals/sign', {
            method: 'POST', body: new Uint8Array([0xff]),
        }) as NextRequest;
        expect((await POST(invalidUtf8)).status).toBe(400);
        const oversized = new Request('http://localhost/api/proposals/sign', {
            method: 'POST', headers: { 'Content-Length': '4200001' }, body: '{}',
        }) as NextRequest;
        expect((await POST(oversized)).status).toBe(400);
        expect(mocks.rpc).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('accepts a valid request at the existing byte limit', async () => {
        const base = JSON.stringify({ ...payload, padding: '' });
        const raw = JSON.stringify({ ...payload, padding: 'x'.repeat(4200000 - Buffer.byteLength(base)) });
        expect(Buffer.byteLength(raw)).toBe(4200000);
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, signatureId, certificateHash, replayed: false }, error: null });
        const res = await POST(new Request('http://localhost/api/proposals/sign', { method: 'POST', body: raw }) as NextRequest);
        expect(res.status).toBe(200);
        expect(mocks.rpc).toHaveBeenCalledOnce();
    });

    it.each([false, true])('returns the actual confirmed replay flag %s and scoped receipt', async replayed => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, signatureId, certificateHash, replayed }, error: null });
        const res = await POST(request(payload));
        expect(res.status).toBe(200);
        expect(res.headers.get('Cache-Control')).toBe('private, no-store');
        expect(await res.json()).toEqual({ success: true, signatureId, certificateHash, replayed });
        expect(mocks.rpc).toHaveBeenCalledOnce();
        expect(mocks.rpc).toHaveBeenCalledWith('sign_proposal', expect.objectContaining({
            token_input: payload.token, signature_data_input: payload.signatureData,
            signer_name_input: payload.signerName, signer_email_input: payload.signerEmail,
        }));
        expect(fetch).not.toHaveBeenCalled();
    });

    it('retains the client rejection only for a confirmed business denial', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: false }, error: null });
        const res = await POST(request(payload));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'Proposta inválida ou indisponível para assinatura.' });
    });

    it.each([
        { data: null, error: { message: 'synthetic private database detail' } },
        { data: null, error: null },
        { data: { success: true, signatureId, certificateHash }, error: null },
        { data: { success: true, signatureId: 'invalid', certificateHash, replayed: false }, error: null },
        { data: { success: true, signatureId, certificateHash: 'invalid', replayed: false }, error: null },
        { data: { success: false }, error: { message: 'synthetic private database detail' } },
    ])('reports an unconfirmed write as an operational failure, not a client rejection', async receipt => {
        mocks.rpc.mockResolvedValueOnce(receipt);
        const res = await POST(request(payload));
        expect(res.status).toBe(502);
        expect(await res.json()).toEqual({ error: 'Assinatura não confirmada. Atualize a proposta antes de tentar novamente.' });
        expect(mocks.rpc).toHaveBeenCalledOnce();
        const logs = vi.mocked(console.error).mock.calls.map(call => String(call[0]));
        const event = JSON.parse(logs[logs.length - 1]);
        expect(event).toMatchObject({ operation: 'proposal.sign', status: 502, outcome: 'response' });
        expect(logs.join(' ')).not.toContain('synthetic private database detail');
        expect(logs.join(' ')).not.toContain(payload.token);
        expect(logs.join(' ')).not.toContain(payload.signatureData);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('sanitizes a thrown database failure and retains an uncertain outcome', async () => {
        mocks.rpc.mockRejectedValueOnce(new Error('synthetic private failure'));
        const res = await POST(request(payload));
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'Assinatura não confirmada. Atualize a proposta antes de tentar novamente.' });
        expect(vi.mocked(console.error).mock.calls.map(call => String(call[0])).join(' ')).not.toContain('synthetic private failure');
        expect(mocks.rpc).toHaveBeenCalledOnce();
    });
});

describe('failure telemetry when the final clock read fails', () => {
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    it('records a failed response without a duration or private response data', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const clock = vi.fn().mockReturnValueOnce(100).mockImplementation(() => { throw new Error('clock unavailable'); });
        vi.stubGlobal('performance', { now: clock });
        const original = new Response('synthetic private response', { status: 502 });
        const handler = vi.fn(async () => original);

        expect(await observeApi('proposal.sign', handler)).toBe(original);
        expect(handler).toHaveBeenCalledOnce();
        expect(log).toHaveBeenCalledOnce();
        const event = JSON.parse(String(log.mock.calls[0][0]));
        expect(event).toMatchObject({ operation: 'proposal.sign', status: 502, outcome: 'response' });
        expect(event.requestId).toBe(original.headers.get('X-CRM-Request-Id'));
        expect(event).not.toHaveProperty('durationMs');
        expect(JSON.stringify(event)).not.toContain('synthetic private response');
    });

    it('records and rethrows the original exception without its private message', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const clock = vi.fn().mockReturnValueOnce(100).mockImplementation(() => { throw new Error('clock unavailable'); });
        vi.stubGlobal('performance', { now: clock });
        const failure = new Error('synthetic private exception');
        const handler = vi.fn(async () => { throw failure; });

        await expect(observeApi('proposal.sign', handler)).rejects.toBe(failure);
        expect(handler).toHaveBeenCalledOnce();
        expect(log).toHaveBeenCalledOnce();
        const event = JSON.parse(String(log.mock.calls[0][0]));
        expect(event).toMatchObject({ operation: 'proposal.sign', status: null, outcome: 'exception' });
        expect(event).not.toHaveProperty('durationMs');
        expect(JSON.stringify(event)).not.toContain(failure.message);
    });
});
