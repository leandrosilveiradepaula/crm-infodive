import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import { POST as send } from '../../app/api/email/send/route';
import { POST as page } from '../../app/api/email/page/route';

const mocks = vi.hoisted(() => ({ mailbox: vi.fn(), graph: vi.fn(), folder: vi.fn() }));
vi.mock('@/lib/mail-graph', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../lib/mail-graph')>();
    return { ...actual, requireMailbox: mocks.mailbox, graphRequest: mocks.graph, loadMailboxFolder: mocks.folder };
});

// Both routes load the same real module by relative path. Keep its guards and
// response helpers while replacing only the provider-facing operations.
vi.mock('../../lib/mail-graph', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../lib/mail-graph')>();
    return { ...actual, requireMailbox: mocks.mailbox, graphRequest: mocks.graph, loadMailboxFolder: mocks.folder };
});

const cases = [
    { name: 'send', post: send, limit: 500000, operation: 'mail.send', body: { to: 'person@example.com', subject: 'Olá', body: 'Mensagem' } },
    { name: 'page', post: page, limit: 18000, operation: 'mail.page', body: { folder: 'inbox', cursor: 'cursor' } },
] as const;

function makeRequest(body: ReadableStream<Uint8Array>, headers: Record<string, string> = {}) {
    const request = new Request('http://localhost/api/email', {
        method: 'POST', headers: { origin: 'http://localhost', ...headers }, body, duplex: 'half',
    } as RequestInit);
    Object.defineProperty(request, 'nextUrl', { value: new URL(request.url) });
    return request as NextRequest;
}

function chunks(values: Uint8Array[]) {
    let reads = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
            reads++;
            const value = values.shift();
            if (value) controller.enqueue(value);
            else controller.close();
        },
        cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    return { stream, reads: () => reads, cancelled: () => cancelled };
}

describe.each(cases)('$name mailbox request body limit', ({ post, limit, body, operation }) => {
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

    it('cancels an oversized chunked body before consuming the rest or calling Graph', async () => {
        const input = chunks([new Uint8Array(limit + 1), new Uint8Array(10)]);
        const response = await post(makeRequest(input.stream));
        expect(response.status).toBe(413);
        expect(await response.json()).toHaveProperty('error');
        expect(input.reads()).toBe(1);
        expect(input.cancelled()).toBe(true);
        expect(mocks.graph).not.toHaveBeenCalled();
        expect(mocks.folder).not.toHaveBeenCalled();
        const id = response.headers.get('X-CRM-Request-Id');
        expect(id).toBeTruthy();
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`"operation":"${operation}"`));
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`"requestId":"${id}"`));
    });

    it('cancels after cumulative chunks exceed the limit despite an understated length header', async () => {
        const input = chunks([new Uint8Array(limit), new Uint8Array(1), new Uint8Array(10)]);
        const response = await post(makeRequest(input.stream, { 'content-length': '1' }));
        expect(response.status).toBe(413);
        expect(input.reads()).toBe(2);
        expect(input.cancelled()).toBe(true);
        expect(mocks.graph).not.toHaveBeenCalled();
        expect(mocks.folder).not.toHaveBeenCalled();
    });

    it('rejects an oversized declared length before reading the stream', async () => {
        const input = chunks([new Uint8Array(1)]);
        const response = await post(makeRequest(input.stream, { 'content-length': String(limit + 1) }));
        expect(response.status).toBe(413);
        expect(input.reads()).toBe(0);
        expect(mocks.graph).not.toHaveBeenCalled();
        expect(mocks.folder).not.toHaveBeenCalled();
    });

    it('enforces bytes rather than character count when content length is absent', async () => {
        const bytes = new TextEncoder().encode(JSON.stringify({ ...body, padding: 'é'.repeat(limit / 2) }));
        const input = chunks([bytes]);
        expect(bytes.length).toBeGreaterThan(limit);
        const response = await post(makeRequest(input.stream));
        expect(response.status).toBe(413);
        expect(input.cancelled()).toBe(true);
        expect(mocks.graph).not.toHaveBeenCalled();
        expect(mocks.folder).not.toHaveBeenCalled();
    });

    it('keeps valid chunked JSON working, including split UTF-8 sequences', async () => {
        const bytes = new TextEncoder().encode(JSON.stringify(body));
        const split = bytes.findIndex(value => value >= 0xc0);
        const index = split < 0 ? 5 : split + 1;
        const input = chunks([bytes.slice(0, index), bytes.slice(index)]);
        const response = await post(makeRequest(input.stream));
        expect(response.status).toBe(operation === 'mail.send' ? 202 : 200);
        if (operation === 'mail.send') {
            expect(await response.json()).toEqual({ success: true, accepted: true, deliveryConfirmed: false });
            expect(mocks.graph).toHaveBeenCalledTimes(1);
            expect(JSON.parse(mocks.graph.mock.calls[0][2].body).message.subject).toBe('Olá');
        } else {
            expect(await response.json()).toEqual({ emails: [], nextCursor: null });
            expect(mocks.folder).toHaveBeenCalledWith(expect.anything(), 'inbox', 'cursor');
        }
    });

    it('returns a sanitized provider failure and records the actual HTTP status', async () => {
        const privateDetail = 'synthetic-provider-detail';
        if (operation === 'mail.send') mocks.graph.mockRejectedValueOnce(new Error(privateDetail));
        else mocks.folder.mockRejectedValueOnce(new Error(privateDetail));
        const input = chunks([new TextEncoder().encode(JSON.stringify(body))]);
        const response = await post(makeRequest(input.stream));
        expect(response.status).toBe(502);
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        expect(await response.text()).not.toContain(privateDetail);
        const id = response.headers.get('X-CRM-Request-Id');
        expect(id).toBeTruthy();
        expect(console.error).toHaveBeenCalledTimes(1);
        const event = JSON.parse(vi.mocked(console.error).mock.calls[0][0] as string);
        expect(event).toMatchObject({ operation, requestId: id, status: 502, outcome: 'response' });
        expect(JSON.stringify(event)).not.toContain(privateDetail);
        expect(operation === 'mail.send' ? mocks.graph : mocks.folder).toHaveBeenCalledTimes(1);
    });

    it('retains origin and mailbox guards before reading the body', async () => {
        const deniedOrigin = chunks([new Uint8Array(limit + 1)]);
        expect((await post(makeRequest(deniedOrigin.stream, { origin: 'http://other.invalid' }))).status).toBe(403);
        expect(deniedOrigin.reads()).toBe(0);
        expect(mocks.mailbox).not.toHaveBeenCalled();
        const { MailError } = await import('../../lib/mail-graph');
        mocks.mailbox.mockRejectedValueOnce(new MailError(401, 'Sessão indisponível.'));
        const deniedSession = chunks([new Uint8Array(limit + 1)]);
        expect((await post(makeRequest(deniedSession.stream))).status).toBe(401);
        expect(deniedSession.reads()).toBe(0);
        expect(mocks.graph).not.toHaveBeenCalled();
        expect(mocks.folder).not.toHaveBeenCalled();
    });
});
