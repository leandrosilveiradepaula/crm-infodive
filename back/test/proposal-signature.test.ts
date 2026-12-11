import { describe, expect, it, vi } from 'vitest';
import { createPublicProposalApi } from '../src/api/public-proposal';
import { SIGNATURE_IMAGE_MAX_BYTES } from '../src/contracts/proposal-signature';
import { parseSignatureImage } from '../src/domain/signature-image';
import { createPublicProposalService } from '../src/services/PublicProposalService';
import { signatureInput, SIGNATURE_PNG } from './fixtures/signature';

const TOKEN = 'a'.repeat(43);
const dataUrl = (bytes: Buffer, type: string) => `data:${type};base64,${bytes.toString('base64')}`;
const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
const SAVED = { outcome: 'ok', replayed: false, signed_at: '2027-01-02T10:00:00+00:00', document_hash: 'b'.repeat(64) };

function setup(result: unknown = SAVED, env: Record<string, string> = {}) {
    const sign = vi.fn(async () => result);
    return { sign, api: createPublicProposalApi(createPublicProposalService({ sign }), env) };
}
const post = (body: unknown, headers: Record<string, string> = {}) => new Request('http://localhost/signature', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
});

describe('signature image (Story 7.4)', () => {
    it.each([['image/png', SIGNATURE_PNG], ['image/jpeg', JPEG], ['image/webp', WEBP]])('accepts %s', (type, bytes) => {
        expect(parseSignatureImage(dataUrl(bytes, type))).toMatchObject({ contentType: type });
    });

    it.each([
        ['bytes of another type', dataUrl(JPEG, 'image/png')],
        ['text declared as an image', dataUrl(Buffer.from('<script></script>'), 'image/png')],
        ['SVG', dataUrl(Buffer.from('<svg/>'), 'image/svg+xml')],
        ['more than the limit', dataUrl(Buffer.concat([SIGNATURE_PNG, Buffer.alloc(SIGNATURE_IMAGE_MAX_BYTES)]), 'image/png')],
        ['not a data URL', 'https://example.invalid/signature.png'],
    ])('refuses %s', (_case, value) => {
        expect(parseSignatureImage(value)).toBeNull();
    });
});

describe('signature request (Story 7.4)', () => {
    it('answers a receipt with nothing about who signed', async () => {
        const { api, sign } = setup();
        const response = await api.sign(post(signatureInput(), { 'user-agent': 'Synthetic browser' }), TOKEN);
        expect(response.status).toBe(200);
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        expect(await response.json()).toEqual({ ok: true,
            data: { signed_at: '2027-01-02T10:00:00.000Z', document_hash: 'b'.repeat(64), replayed: false } });
        expect(sign).toHaveBeenCalledWith(TOKEN, expect.objectContaining({
            signer_email: 'signer@example.invalid', content_type: 'image/png', signer_ip: null, user_agent: 'Synthetic browser',
        }), SIGNATURE_PNG);
    });

    it.each([
        [{}, null],
        [{ CRM_TRUSTED_PROXY: 'none' }, null],
        [{ CRM_TRUSTED_PROXY: 'vercel' }, '203.0.113.10'],
    ])('with %o records the IP %s, and never the one of a generic header', async (env, ip) => {
        const { api, sign } = setup(SAVED, env as Record<string, string>);
        await api.sign(post(signatureInput(), {
            'x-vercel-forwarded-for': '203.0.113.10', 'x-forwarded-for': '198.51.100.7', 'x-real-ip': '198.51.100.7',
        }), TOKEN);
        expect(sign).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ signer_ip: ip }), expect.anything());
    });

    it.each([
        ['terms not accepted', { ...signatureInput(), agreed_to_terms: false }],
        ['no name', { ...signatureInput(), signer_name: ' ' }],
        ['an invalid e-mail', { ...signatureInput(), signer_email: 'not-an-email' }],
        ['an extra field', { ...signatureInput(), signer_ip: '198.51.100.7' }],
        ['an image that is not one', signatureInput(Buffer.from('text'))],
        ['a body that is not JSON', 'not json'],
        ['a body above the limit', 'x'.repeat(800 * 1024)],
    ])('refuses %s without reaching the database', async (_case, body) => {
        const { api, sign } = setup();
        const response = await api.sign(post(body), TOKEN);
        expect(response.status).toBe(400);
        expect(sign).not.toHaveBeenCalled();
    });

    it.each([
        ['not_found', 404], ['rate_limited', 429], ['conflict', 409], ['invalid', 400],
    ])('answers %s with status %i', async (outcome, status) => {
        const { api } = setup({ outcome });
        expect((await api.sign(post(signatureInput()), TOKEN)).status).toBe(status);
    });

    it('logs neither the token nor the signer when the database fails', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const api = createPublicProposalApi(createPublicProposalService({
            sign: async () => { throw new Error(`failed for ${TOKEN} signer@example.invalid`); },
        }), {});
        const response = await api.sign(post(signatureInput()), TOKEN);
        expect(response.status).toBe(500);
        const written = JSON.stringify(log.mock.calls) + await response.text();
        expect(written).not.toContain(TOKEN);
        expect(written).not.toContain('example.invalid');
        log.mockRestore();
    });
});
