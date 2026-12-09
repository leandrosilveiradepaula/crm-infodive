import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createDomainRpcHandler, declareRpcOperation } from '../src/api/rpc-handler';
import { CRM_ERRORS } from '../src/contracts/api-rpc';
import { EnvValidationError, parseBackEnv, parseRequestProtectionEnv } from '../src/lib/env';
import { hashRequestIdentifier, hashRpcArguments } from '../src/lib/request-hash';
import { enforceLoginRateLimit, enforcePublicTokenRateLimit, readTrustedClientIp } from '../src/services/RateLimitService';

const SECRET = 'synthetic-request-hash-secret-for-unit-tests-only';
const ORIGIN = 'https://crm.example.invalid';
beforeEach(() => { vi.stubEnv('CRM_REQUEST_HASH_SECRET', SECRET); vi.stubEnv('CRM_TRUSTED_PROXY', 'none'); });
afterEach(() => vi.unstubAllEnvs());

function incoming(headers: HeadersInit = {}) { return new Request(`${ORIGIN}/login`, { headers }); }
const forgedHeaderCases: Array<Record<string, string>> = [
    {}, { 'x-forwarded-for': '192.0.2.1' }, { 'x-real-ip': '192.0.2.1' },
    { 'x-vercel-forwarded-for': '192.0.2.1', 'x-forwarded-for': '198.51.100.1' },
];

describe('trusted ingress and fail-closed login limit', () => {
    it.each(forgedHeaderCases)('ignores forged forwarding headers without configured trusted proxy: %j', async (headers) => {
        const counter = vi.fn(async () => true);
        expect(readTrustedClientIp(incoming(headers), 'none')).toBeNull();
        const handle = createDomainRpcHandler('synthetic-login', { start: declareRpcOperation({ schema: z.tuple([]), kind: 'read',
            handler: async () => { await enforceLoginRateLimit(incoming(headers), counter); return true; } }) });
        const response = await handle(new Request(`${ORIGIN}/api/login`, { method: 'POST', body: '{"op":"start"}' }));
        expect(response.status).toBe(429);
        expect(await response.json()).toEqual({ ok: false, error: { code: 'CRM_RATE_LIMITED', message: CRM_ERRORS.CRM_RATE_LIMITED.message } });
        expect(counter).not.toHaveBeenCalled();
    });

    it.each([null, '', 'not-an-ip', '192.0.2.1, 198.51.100.1', '192.0.2.1:1234', '[2001:db8::1]', 'fe80::1%eth0'])
        ('rejects missing/malformed trusted IP (%s) without a generic-header fallback', async (ip) => {
            vi.stubEnv('CRM_TRUSTED_PROXY', 'vercel');
            const headers = new Headers({ 'x-forwarded-for': '192.0.2.1', 'x-real-ip': '192.0.2.1' });
            if (ip !== null) headers.set('x-vercel-forwarded-for', ip);
            const counter = vi.fn(async () => true);
            await expect(enforceLoginRateLimit(incoming(headers), counter)).rejects.toMatchObject({ code: 'CRM_RATE_LIMITED' });
            expect(counter).not.toHaveBeenCalled();
        });

    it('uses only the Vercel-protected IP, hashes it, and commits a denied decision before throwing', async () => {
        vi.stubEnv('CRM_TRUSTED_PROXY', 'vercel');
        const request = incoming({ 'x-vercel-forwarded-for': '192.0.2.1', 'x-forwarded-for': '198.51.100.1' });
        const counter = vi.fn(async () => false);
        await expect(enforceLoginRateLimit(request, counter)).rejects.toMatchObject({ code: 'CRM_RATE_LIMITED', status: 429 });
        expect(counter).toHaveBeenCalledWith('login', hashRequestIdentifier(SECRET, 'rate-limit:login', '192.0.2.1'));
    });

    it('normalizes equivalent IPv6 and IPv4-mapped addresses to the same bucket', () => {
        for (const ip of ['2001:0db8:0:0:0:0:0:1', '2001:DB8::1']) {
            expect(readTrustedClientIp(incoming({ 'x-vercel-forwarded-for': ip }), 'vercel')).toBe('2001:db8::1');
        }
        for (const ip of ['192.0.2.1', '::ffff:192.0.2.1', '::ffff:c000:201']) {
            expect(readTrustedClientIp(incoming({ 'x-vercel-forwarded-for': ip }), 'vercel')).toBe('192.0.2.1');
        }
    });

    it('never accepts a blank token as a shared public bucket', async () => {
        const counter = vi.fn(async () => true);
        await expect(enforcePublicTokenRateLimit('signature', ' ', counter)).rejects.toMatchObject({ code: 'CRM_RATE_LIMITED' });
        expect(counter).not.toHaveBeenCalled();
    });
});

describe('validated request-protection configuration', () => {
    it('defaults to no trusted proxy and requires a long server-only hashing secret when used', () => {
        expect(parseRequestProtectionEnv({ CRM_REQUEST_HASH_SECRET: SECRET })).toEqual({ CRM_REQUEST_HASH_SECRET: SECRET, CRM_TRUSTED_PROXY: 'none' });
        expect(() => parseRequestProtectionEnv({})).toThrow(EnvValidationError);
        expect(() => parseRequestProtectionEnv({ CRM_REQUEST_HASH_SECRET: 'short' })).toThrow(EnvValidationError);
        expect(() => parseRequestProtectionEnv({ CRM_REQUEST_HASH_SECRET: SECRET, CRM_TRUSTED_PROXY: 'arbitrary' })).toThrow(EnvValidationError);
    });

    it('validates these optional settings when a database connection is created, without exposing supplied values', () => {
        const invalid = 'synthetic-private-short';
        try {
            parseBackEnv({ DATABASE_URL: 'postgresql://synthetic:synthetic@127.0.0.1/synthetic', CRM_REQUEST_HASH_SECRET: invalid });
            expect.unreachable();
        } catch (error) {
            expect(error).toBeInstanceOf(EnvValidationError);
            expect((error as Error).message).not.toContain(invalid);
        }
        expect(() => parseBackEnv({ DATABASE_URL: 'postgresql://synthetic:synthetic@127.0.0.1/synthetic', CRM_TRUSTED_PROXY: 'arbitrary' })).toThrow(EnvValidationError);
    });
});

describe('canonical request fingerprints', () => {
    it('ignores object-key order, retaining array order, types and actual values', async () => {
        const first = await hashRpcArguments(SECRET, [{ a: 1, b: 'synthetic' }]);
        expect(await hashRpcArguments(SECRET, [{ b: 'synthetic', a: 1 }])).toBe(first);
        expect(await hashRpcArguments(SECRET, [{ a: '1', b: 'synthetic' }])).not.toBe(first);
        expect(await hashRpcArguments(SECRET, [1, 2])).not.toBe(await hashRpcArguments(SECRET, [2, 1]));
    });

    it('hashes multipart content rather than random boundaries and detects changed file bytes', async () => {
        function form(bytes: string) {
            const result = new FormData(); result.set('note', 'synthetic');
            result.set('file', new File([bytes], 'synthetic.txt', { type: 'text/plain' })); return result;
        }
        expect(await hashRpcArguments(SECRET, [form('same')])).toBe(await hashRpcArguments(SECRET, [form('same')]));
        expect(await hashRpcArguments(SECRET, [form('same')])).not.toBe(await hashRpcArguments(SECRET, [form('different')]));
    });

    it('uses secret-dependent domain-separated hashes, never plaintext identifiers', () => {
        const token = 'synthetic-identifier';
        const keyHash = hashRequestIdentifier(SECRET, 'idempotency-key', token);
        expect(keyHash).toMatch(/^[a-f0-9]{64}$/); expect(keyHash).not.toContain(token);
        expect(hashRequestIdentifier(SECRET, 'rate-limit:login', token)).not.toBe(keyHash);
        expect(hashRequestIdentifier(`${SECRET}-rotated`, 'idempotency-key', token)).not.toBe(keyHash);
    });

    it('distinguishes a form from JSON imitating its canonical fields', async () => {
        const form = new FormData(); form.set('note', 'synthetic');
        const formHash = await hashRpcArguments(SECRET, [form]);
        expect(await hashRpcArguments(SECRET, [{ form: [['note', { text: 'synthetic' }]] }])).not.toBe(formHash);
        expect(await hashRpcArguments(SECRET, [['form', [['note', { text: 'synthetic' }]]]])).not.toBe(formHash);
    });
});
