import { afterEach, expect, it, vi } from 'vitest';
import { observeApi } from '../../lib/operational-telemetry';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('runs the handler even when request ID generation fails', async () => {
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => { throw new Error('unavailable'); });
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = new Response(new Uint8Array([1, 2, 3]), {
        status: 202,
        headers: { 'Set-Cookie': 'example=value; HttpOnly', 'X-CRM-Request-Id': 'caller-value' },
    });
    const handler = vi.fn(async () => response);

    const actual = await observeApi('mail.send', handler);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(actual).toBe(response);
    expect(actual.status).toBe(202);
    expect(actual.headers.get('Set-Cookie')).toBe('example=value; HttpOnly');
    expect(actual.headers.get('X-CRM-Request-Id')).toBeNull();
    expect(new Uint8Array(await actual.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));

    const failure = new Error('handler failure');
    await expect(observeApi('mail.send', async () => { throw failure; })).rejects.toBe(failure);
    expect(info).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
});

it('runs the handler and retains a generated request ID when the initial clock fails', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(id);
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = new Response('ok', { headers: { 'X-CRM-Request-Id': 'caller-value' } });
    const handler = vi.fn(async () => response);
    vi.stubGlobal('performance', { now: () => { throw new Error('clock unavailable'); } });
    const pending = observeApi('mail.page', handler);
    vi.unstubAllGlobals();

    expect(await pending).toBe(response);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(response.headers.get('X-CRM-Request-Id')).toBe(id);
    expect(await response.text()).toBe('ok');
    expect(info).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
});
