import { CrmApiError, type RpcEnvelope } from '../contracts/api-rpc';
import type { StoredRpcResponse } from '../contracts/request-protection';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { hasDatabaseDetails } from '../lib/database-error';
import { parseRequestProtectionEnv } from '../lib/env';
import { hashRequestIdentifier, hashRpcArguments } from '../lib/request-hash';
import { deleteExpiredIdempotencyKeys, findIdempotencyResponse, lockIdempotencyKey,
    storeIdempotencyResponse } from '../repositories/idempotency-repository';

export function serializeRpcSuccess(data: unknown): StoredRpcResponse {
    const envelope: RpcEnvelope<unknown> = { ok: true, data: data === undefined ? null : data };
    return { status: 200, body: JSON.stringify(envelope) };
}

export function serializeRpcFailure(error: CrmApiError): StoredRpcResponse {
    const envelope: RpcEnvelope<never> = { ok: false, error: { code: error.code, message: error.message } };
    return { status: error.status, body: JSON.stringify(envelope) };
}

/** All business writes, audit events and the full public response commit
 * together. A savepoint permits replaying typed 4xx without partial writes. */
export async function executeIdempotentRpc(input: {
    actor: Actor; operation: string; key: string; args: unknown[];
}, work: (tx: ActorTransaction) => Promise<unknown>, runWithActor: typeof withActor = withActor): Promise<StoredRpcResponse> {
    const env = parseRequestProtectionEnv();
    const keyHash = hashRequestIdentifier(env.CRM_REQUEST_HASH_SECRET, 'idempotency-key', input.key);
    const requestHash = await hashRpcArguments(env.CRM_REQUEST_HASH_SECRET, input.args);
    return runWithActor(input.actor, async (tx) => {
        await lockIdempotencyKey(tx, input.operation, keyHash);
        await deleteExpiredIdempotencyKeys(tx);
        const previous = await findIdempotencyResponse(tx, input.operation, keyHash);
        if (previous) {
            if (previous.request_hash !== requestHash) {
                throw new CrmApiError('CRM_CONFLICT', 'Idempotency-Key já usada com outros dados.');
            }
            return { status: previous.response_status, body: previous.response_body };
        }
        let response: StoredRpcResponse;
        try {
            response = await tx.transaction(async (actionTx) => serializeRpcSuccess(await work(actionTx)));
        } catch (error) {
            if (!(error instanceof CrmApiError) || hasDatabaseDetails(error) || error.status < 400 || error.status >= 500) throw error;
            response = serializeRpcFailure(error);
        }
        await storeIdempotencyResponse(tx, { operation: input.operation, keyHash, requestHash, response });
        return response;
    });
}
