import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createDomainRpcHandler, declareRpcOperation } from '../src/api/rpc-handler';
import { CrmApiError, CRM_ERRORS, rpcPayloadSchema } from '../src/contracts/api-rpc';
import { EnvValidationError, parseRpcEnv } from '../src/lib/env';

const { logError } = vi.hoisted(() => ({ logError: vi.fn() }));
vi.mock('../src/lib/operational-telemetry', () => ({ logOperationalError: logError }));
const ORIGIN = 'https://crm.example.invalid';

function request(op: string, args: unknown[] = [], origin: string | null = ORIGIN) {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (origin !== null) headers.set('Origin', origin);
    return new Request(`${ORIGIN}/api/crm/synthetic`, { method: 'POST', headers, body: JSON.stringify({ op, args }) });
}

beforeEach(() => { vi.stubEnv('SITE_URL', ORIGIN); vi.clearAllMocks(); });
afterEach(() => vi.unstubAllEnvs());

describe('declared RPC operations', () => {
    // Exercise the strict object contract exported by contracts/, with a typed
    // tuple as a synthetic operation's arguments. No real domain is ported here.
    const schema = z.tuple([rpcPayloadSchema]);

    it.each([
        { op: 'synthetic', args: [], extra: 'forbidden' },
        { op: 12, args: [] },
        { op: 'synthetic', args: 'wrong' },
    ])('rejects extra fields and wrong types before calling the declared handler: %j', async (input) => {
        const run = vi.fn(async () => 'should not run');
        const handler = createDomainRpcHandler('synthetic', { save: declareRpcOperation({ schema, kind: 'write', handler: run }) });
        const response = await handler(request('save', [input]));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_VALIDATION', message: CRM_ERRORS.CRM_VALIDATION.message } });
        expect(run).not.toHaveBeenCalled();
    });

    it('executes a valid strict contract and returns its result without caching', async () => {
        const run = vi.fn(async (input: z.output<typeof rpcPayloadSchema>) => ({ name: input.op.toUpperCase(), count: input.args.length }));
        const handler = createDomainRpcHandler('synthetic', { save: declareRpcOperation({ schema, kind: 'write', handler: run }) });
        const response = await handler(request('save', [{ op: 'sample', args: [1, 2] }]));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true, data: { name: 'SAMPLE', count: 2 } });
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(run).toHaveBeenCalledOnce();
    });

    it.each([
        ['CRM_VALIDATION', 400], ['CRM_UNAUTHENTICATED', 401], ['CRM_FORBIDDEN', 403],
        ['CRM_FORBIDDEN_ORIGIN', 403], ['CRM_NOT_FOUND', 404], ['CRM_METHOD_NOT_ALLOWED', 405],
        ['CRM_CONFLICT', 409], ['CRM_RATE_LIMITED', 429], ['CRM_INTERNAL', 500],
    ] as const)('maps typed %s to HTTP %i', async (code, status) => {
        const typed = new CrmApiError(code);
        const handler = createDomainRpcHandler('synthetic', { fail: declareRpcOperation({
            schema: z.tuple([]), kind: 'read', handler: async () => { throw typed; },
        }) });
        const response = await handler(request('fail'));
        expect(response.status).toBe(status);
        expect(await response.json()).toEqual({ ok: false, error: { code, message: CRM_ERRORS[code].message } });
    });

    it.each([null, 'null', 'https://external.example.invalid', `${ORIGIN}/path`, 'http://crm.example.invalid'])
        ('refuses an absent or different write Origin (%s) before invoking the operation', async (origin) => {
            const run = vi.fn(async () => null);
            const handler = createDomainRpcHandler('synthetic', { save: declareRpcOperation({ schema: z.tuple([]), kind: 'write', handler: run }) });
            const response = await handler(request('save', [], origin));
            expect(response.status).toBe(403);
            expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_FORBIDDEN_ORIGIN', message: CRM_ERRORS.CRM_FORBIDDEN_ORIGIN.message } });
            expect(run).not.toHaveBeenCalled();
        });

    it('uses SITE_URL rather than the request host and permits declared reads without an Origin', async () => {
        vi.stubEnv('SITE_URL', 'https://configured.example.invalid');
        const run = vi.fn(async () => 'read');
        const handler = createDomainRpcHandler('synthetic', {
            save: declareRpcOperation({ schema: z.tuple([]), kind: 'write', handler: run }),
            read: declareRpcOperation({ schema: z.tuple([]), kind: 'read', handler: run }),
        });
        expect((await handler(request('save'))).status).toBe(403);
        expect((await handler(request('save', [], 'https://configured.example.invalid'))).status).toBe(200);
        expect((await handler(request('read', [], null))).status).toBe(200);
    });

    it.each([
        new Error('Unauthorized: synthetic internal stack and customer data'),
        Object.assign(new Error('Synthetic internal error'), { status: 409 }),
        { code: 'CRM_CONFLICT', message: 'Untyped object' },
    ])('sanitizes and records unexpected modern errors without message/status inference: %j', async (error) => {
        const handler = createDomainRpcHandler('synthetic', { fail: declareRpcOperation({
            schema: z.tuple([]), kind: 'write', handler: async () => { throw error; },
        }) });
        const response = await handler(request('fail'));
        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_INTERNAL', message: CRM_ERRORS.CRM_INTERNAL.message } });
        expect(logError).toHaveBeenCalledWith('api.synthetic.fail', error);
    });

    it('normalizes undefined success to null', async () => {
        const handler = createDomainRpcHandler('synthetic', { read: declareRpcOperation({
            schema: z.tuple([]), kind: 'read', handler: async () => undefined,
        }) });
        expect(await (await handler(request('read'))).json()).toEqual({ ok: true, data: null });
    });
});

describe('transport and temporary compatibility', () => {
    it('rejects invalid JSON, transport fields/types, methods and inherited/unknown operations', async () => {
        const run = vi.fn(async () => null);
        const handler = createDomainRpcHandler('theme', { save: run });
        const get = await handler(new Request(`${ORIGIN}/api/crm/theme`));
        expect(get.status).toBe(405);
        expect((await get.json()).error.code).toBe('CRM_METHOD_NOT_ALLOWED');
        for (const body of ['{broken', 'null', JSON.stringify({ op: 'save', args: {}, }), JSON.stringify({ op: 'save', args: [], extra: true })]) {
            const response = await handler(new Request(`${ORIGIN}/api/crm/theme`, { method: 'POST', body }));
            expect(response.status).toBe(400);
            expect((await response.json()).error.code).toBe('CRM_VALIDATION');
        }
        for (const op of ['missing', 'toString', '__proto__']) {
            const response = await handler(request(op));
            expect(response.status).toBe(404);
            expect((await response.json()).error.code).toBe('CRM_NOT_FOUND');
        }
        expect(run).not.toHaveBeenCalled();
    });

    it('preserves existing legacy JSON arguments, business messages and known numeric statuses without regex', async () => {
        const handler = createDomainRpcHandler('theme', {
            echo: async (value: string) => value.toUpperCase(),
            business: async () => { throw new Error('Oportunidade inválida.'); },
            conflict: async () => { throw Object.assign(new Error('Versão desatualizada.'), { status: 409 }); },
            prefix: async () => { throw new Error('Unauthorized: texto sem tipo'); },
        });
        expect(await (await handler(request('echo', ['synthetic']))).json()).toEqual({ ok: true, data: 'SYNTHETIC' });
        for (const [op, status, code, message] of [
            ['business', 400, 'CRM_VALIDATION', 'Oportunidade inválida.'],
            ['conflict', 409, 'CRM_CONFLICT', 'Versão desatualizada.'],
            ['prefix', 400, 'CRM_VALIDATION', 'Unauthorized: texto sem tipo'],
        ] as const) {
            const response = await handler(request(op));
            expect(response.status).toBe(status);
            expect(await response.json()).toEqual({ ok: false, error: { code, message } });
        }
    });

    it.each([
        { code: '23505', message: 'private SQL', details: 'private row' },
        Object.assign(new Error('private SQL'), { code: '23505' }),
        Object.assign(new Error('private details'), { details: 'private row' }),
        Object.assign(new Error('private hint'), { hint: 'private schema' }),
        new Error('wrapped SQL', { cause: { code: '42501' } }),
        { status: 409, message: 'not an Error' },
        'private string',
    ])('sanitizes legacy database objects/Errors, wrappers and non-Errors: %j', async (error) => {
        const handler = createDomainRpcHandler('theme', { fail: async () => { throw error; } });
        const response = await handler(request('fail'));
        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_INTERNAL', message: CRM_ERRORS.CRM_INTERNAL.message } });
        expect(logError).toHaveBeenCalledWith('api.theme.fail', error);
    });

    it('requires Origin for legacy operations and refuses raw handlers in new domains', async () => {
        const run = vi.fn(async () => null);
        const legacy = createDomainRpcHandler('theme', { save: run });
        expect((await legacy(request('save', [], null))).status).toBe(403);
        const modern = createDomainRpcHandler('new-domain', { save: run });
        const response = await modern(request('save'));
        expect(response.status).toBe(500);
        expect((await response.json()).error.code).toBe('CRM_INTERNAL');
        expect(run).not.toHaveBeenCalled();
    });

    it('preserves multipart metadata, file bytes and form fields, removing only RPC metadata', async () => {
        const handler = createDomainRpcHandler('theme', { upload: async (id: string, form: FormData) => {
            const file = form.get('file');
            return { id, note: form.get('note'), bytes: file instanceof File ? await file.text() : null,
                reserved: form.has('__op') || form.has('__args') };
        } });
        const form = new FormData();
        form.set('__op', 'upload'); form.set('__args', JSON.stringify(['synthetic-id']));
        form.set('note', 'Synthetic note'); form.set('file', new File(['synthetic bytes'], 'sample.txt'));
        const response = await handler(new Request(`${ORIGIN}/api/crm/theme`, { method: 'POST', headers: { Origin: ORIGIN }, body: form }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true, data: { id: 'synthetic-id', note: 'Synthetic note', bytes: 'synthetic bytes', reserved: false } });
        form.set('__args', '{}');
        const invalid = await handler(new Request(`${ORIGIN}/api/crm/theme`, { method: 'POST', headers: { Origin: ORIGIN }, body: form }));
        expect(invalid.status).toBe(400);
        expect((await invalid.json()).error.code).toBe('CRM_VALIDATION');
    });
});

describe('validated RPC environment', () => {
    it.each([undefined, '', 'invalid', 'ftp://example.invalid', 'https://user:pass@example.invalid', `${ORIGIN}/path`, `${ORIGIN}?a=1`, `${ORIGIN}#fragment`])
        ('fails closed for invalid SITE_URL (%s) without exposing configuration to the client', async (siteUrl) => {
            expect(() => parseRpcEnv({ SITE_URL: siteUrl })).toThrow(EnvValidationError);
            vi.stubEnv('SITE_URL', siteUrl ?? '');
            const run = vi.fn(async () => null);
            const handler = createDomainRpcHandler('theme', { save: run });
            const response = await handler(request('save'));
            expect(response.status).toBe(500);
            expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_INTERNAL', message: CRM_ERRORS.CRM_INTERNAL.message } });
            expect(run).not.toHaveBeenCalled();
            expect(logError).toHaveBeenCalledOnce();
        });

    it('accepts one explicit HTTP(S) origin without requiring the new database env', () => {
        expect(parseRpcEnv({ SITE_URL: `${ORIGIN}/` })).toEqual({ SITE_URL: ORIGIN });
        expect(parseRpcEnv({ SITE_URL: 'http://127.0.0.1:3000' })).toEqual({ SITE_URL: 'http://127.0.0.1:3000' });
    });
});
