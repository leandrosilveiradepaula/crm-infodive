import { sql } from 'drizzle-orm';
import type { StoredRpcResponse } from '../contracts/request-protection';
import type { ActorTransaction } from '../db/actor';

export async function lockIdempotencyKey(tx: ActorTransaction, operation: string, keyHash: string): Promise<void> {
    // A transaction-scoped lock also serializes the first request, before a row
    // exists. A hash collision merely serializes unrelated requests, safely.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(json_build_array(
        current_setting('app.organization_id'), current_setting('app.user_id'), ${operation}::text, ${keyHash}::text)::text, 0))`);
}

export async function deleteExpiredIdempotencyKeys(tx: ActorTransaction): Promise<void> {
    await tx.execute(sql`DELETE FROM public.idempotency_keys WHERE expires_at <= statement_timestamp()`);
}

export async function findIdempotencyResponse(tx: ActorTransaction, operation: string, keyHash: string) {
    const result = await tx.execute<{ request_hash: string; response_status: number; response_body: string }>(sql`
        SELECT request_hash, response_status, response_body FROM public.idempotency_keys
        WHERE operation = ${operation} AND key_hash = ${keyHash} AND expires_at > statement_timestamp()`);
    return result.rows[0];
}

export async function storeIdempotencyResponse(tx: ActorTransaction, input: {
    operation: string; keyHash: string; requestHash: string; response: StoredRpcResponse;
}): Promise<void> {
    await tx.execute(sql`INSERT INTO public.idempotency_keys
        (operation, key_hash, request_hash, response_status, response_body)
        VALUES (${input.operation}, ${input.keyHash}, ${input.requestHash}, ${input.response.status}, ${input.response.body})`);
}
