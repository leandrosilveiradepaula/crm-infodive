import { sql } from 'drizzle-orm';
import { RATE_LIMITS, type RateLimitScope } from '../contracts/request-protection';
import type { ActorTransaction } from '../db/actor';

export async function incrementRateLimit(tx: ActorTransaction, scope: RateLimitScope, keyHash: string): Promise<boolean> {
    const { limit, windowSeconds } = RATE_LIMITS[scope];
    await tx.execute(sql`DELETE FROM public.rate_limit_counters WHERE expires_at <= statement_timestamp()`);
    const result = await tx.execute<{ request_count: number }>(sql`
        INSERT INTO public.rate_limit_counters (scope, key_hash, window_start, request_count, expires_at)
        SELECT ${scope}, ${keyHash}, window_start, 1, window_start + interval '24 hours'
        FROM (SELECT date_bin(make_interval(secs => ${windowSeconds}), statement_timestamp(),
            '1970-01-01'::timestamptz) AS window_start) AS bucket
        ON CONFLICT (scope, key_hash, window_start) DO UPDATE
        SET request_count = LEAST(rate_limit_counters.request_count + 1, ${limit + 1}), updated_at = statement_timestamp()
        RETURNING request_count`);
    return result.rows[0].request_count <= limit;
}
