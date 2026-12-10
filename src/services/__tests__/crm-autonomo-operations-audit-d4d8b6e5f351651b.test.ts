import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import { POST as send } from '../../app/api/email/send/route';
import { POST as page } from '../../app/api/email/page/route';

const mocks = vi.hoisted(() => ({ mailbox: vi.fn(), graph: vi.fn(), folder: vi.fn() }));
vi.mock('../../lib/mail-graph', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../lib/mail-graph')>();
    return { ...actual, requireMailbox: mocks.mailbox, graphRequest: mocks.graph, loadMailboxFolder: mocks.folder };
});

function request(chunks: Uint8Array[], origin = 'http://localhost') {
    const stream = new ReadableStream<Uint8Array>({
        start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); },
    });
    const req = new Request('http://localhost/api/email', {
        method: 'POST', headers: { origin }, body: stream, duplex: 'half',
    } as RequestInit);
    Object.defineProperty(req, 'nextUrl', { value: new URL(req.url) });
    return req as NextRequest;
}
const bytes = (text: string) => new TextEncoder().encode(text);
const cases = [
    { post: send, operation: 'mail.send', prefix: '{"to":"p@example.com","subject":"Olá', suffix: '","body":"Mensagem"}', status: 202 },
    { post: page, operation: 'mail.page', prefix: '{"folder":"inbox","cursor":"fixture.fixture.fixture","note":"página', suffix: '"}', status: 200 },
] as const;

describe.each(cases)('$operation UTF-8 boundary', ({ post, operation, prefix, suffix, status }) => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
        mocks.mailbox.mockResolvedValue({ changed: false });
        mocks.graph.mockResolvedValue(new Response(null, { status: 202 }));
        mocks.folder.mockResolvedValue({ emails: [], nextCursor: null });
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

    it.each([{ invalid: [0xff] }, { invalid: [0xc3] }, { invalid: [0xe2, 0x28, 0xa1] }])('rejects malformed bytes $invalid without contacting the provider', async ({ invalid }) => {
        const response = await post(request([bytes(prefix), new Uint8Array(invalid), bytes(suffix)]));
        expect(response.status).toBe(400);
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        expect(await response.json()).toHaveProperty('error');
        expect(mocks.graph).not.toHaveBeenCalled();
        expect(mocks.folder).not.toHaveBeenCalled();
        const event = JSON.parse(vi.mocked(console.info).mock.calls[0][0] as string);
        expect(event).toMatchObject({ operation, status: 400, outcome: 'response' });
        expect(event.requestId).toBe(response.headers.get('X-CRM-Request-Id'));
        expect(JSON.stringify(event)).not.toContain(prefix);
    });

    it('preserves valid split multibyte characters and an explicitly encoded replacement character', async () => {
        const value = bytes(prefix + '�' + suffix);
        const split = value.findIndex(byte => byte >= 0xc0) + 1;
        const response = await post(request([value.slice(0, split), value.slice(split)]));
        expect(response.status).toBe(status);
        if (operation === 'mail.send') {
            expect(mocks.graph).toHaveBeenCalledTimes(1);
            expect(JSON.parse(mocks.graph.mock.calls[0][2].body).message.subject).toBe('Olá�');
            expect(await response.json()).toEqual({ success: true, accepted: true, deliveryConfirmed: false });
        } else {
            expect(mocks.folder).toHaveBeenCalledWith(expect.anything(), 'inbox', 'fixture.fixture.fixture');
        }
    });

    it('still checks origin before the mailbox and provider', async () => {
        const response = await post(request([bytes(prefix), new Uint8Array([0xff]), bytes(suffix)], 'http://other.invalid'));
        expect(response.status).toBe(403);
        expect(mocks.mailbox).not.toHaveBeenCalled();
        expect(mocks.graph).not.toHaveBeenCalled();
        expect(mocks.folder).not.toHaveBeenCalled();
    });
});
