import { EventEmitter } from 'node:events';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { trackPool } from './db/pool-lifecycle';

function poolFixture() {
    const pool = Object.assign(new EventEmitter(), {
        ending: false, ended: false,
        end: vi.fn(async () => { pool.ending = true; pool.ended = true; }),
    });
    // Only the documented events, state and end() of pg.Pool are needed to
    // deterministically reproduce its early end-resolution, without a network.
    return { pool, close: trackPool(pool as unknown as Pool) };
}

describe('PostgreSQL test pool teardown', () => {
    it('waits for every physical client end after Pool.end has resolved', async () => {
        const { pool, close } = poolFixture();
        const first = new EventEmitter();
        const second = new EventEmitter();
        pool.emit('connect', first); pool.emit('connect', second);
        let settled = false;
        const closing = close().then(() => { settled = true; });
        await Promise.resolve();
        expect(pool.end).toHaveBeenCalledOnce();
        expect(pool.ended).toBe(true);
        expect(settled).toBe(false);
        first.emit('end');
        await Promise.resolve();
        expect(settled).toBe(false);
        second.emit('end');
        await closing;
        expect(settled).toBe(true);
    });

    it('drains a pool already ended by createActorDatabase.close or a test finally', async () => {
        const { pool, close } = poolFixture();
        const client = new EventEmitter();
        pool.emit('connect', client);
        await pool.end();
        let settled = false;
        const closing = close().then(() => { settled = true; });
        await Promise.resolve();
        expect(settled).toBe(false);
        expect(pool.end).toHaveBeenCalledOnce();
        client.emit('end');
        await closing;
        expect(settled).toBe(true);
    });

    it('shares one close promise for a pool captured by both harness and mock', async () => {
        const { pool, close } = poolFixture();
        const again = trackPool(pool as unknown as Pool);
        expect(again).toBe(close);
        await Promise.all([close(), again()]);
        expect(pool.end).toHaveBeenCalledOnce();
    });

    it('propagates a pool end failure instead of hiding it', async () => {
        const { pool, close } = poolFixture();
        const failure = new Error('Synthetic close failure');
        pool.end.mockRejectedValue(failure);
        await expect(close()).rejects.toBe(failure);
    });
});
