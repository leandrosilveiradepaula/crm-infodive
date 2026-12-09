import type { Pool } from 'pg';

const closers = new WeakMap<Pool, () => Promise<void>>();

/** pg-pool can resolve end() before idle clients emit end. Track connections
 * from creation so dropping the disposable database cannot terminate a client
 * whose socket is still closing. No errors are swallowed or listeners muted. */
export function trackPool(pool: Pool): () => Promise<void> {
    const existing = closers.get(pool);
    if (existing) return existing;
    const connections = new Set<Promise<void>>();
    pool.on('connect', (client) => {
        const closed = new Promise<void>((resolve) => client.once('end', resolve));
        connections.add(closed);
        void closed.then(() => connections.delete(closed));
    });
    let closing: Promise<void> | undefined;
    const close = () => closing ??= (async () => {
        if (!pool.ending && !pool.ended) await pool.end();
        await Promise.all(connections);
    })();
    closers.set(pool, close);
    return close;
}
