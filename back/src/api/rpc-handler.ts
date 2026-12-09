import type { z } from 'zod';
import { CrmApiError, CRM_ERRORS, rpcPayloadSchema, type CrmErrorCode } from '../contracts/api-rpc';
import { idempotencyKeySchema, type StoredRpcResponse } from '../contracts/request-protection';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { EnvValidationError, parseRpcEnv } from '../lib/env';
import { logOperationalError } from '../lib/operational-telemetry';
import { executeIdempotentRpc, serializeRpcFailure, serializeRpcSuccess } from '../services/IdempotencyService';

export type DomainRpcHandler = (...args: never[]) => Promise<unknown>;
const operationBrand: unique symbol = Symbol('RpcOperation');
interface RpcOperation {
    [operationBrand]: true;
    kind: 'read' | 'write';
    invoke(args: unknown[], context: OperationContext): Promise<StoredRpcResponse>;
    legacyOwner?: string;
}
export type DomainRpcRegistry = Record<string, DomainRpcHandler | RpcOperation>;

interface OperationContext {
    request: Request;
    operation: string;
    withActor: typeof withActor;
}

type OperationDefinition<TSchema extends z.ZodType<unknown[]>> = {
    schema: TSchema;
    kind: 'read' | 'write';
    handler: (...args: z.output<TSchema>) => Promise<unknown>;
} | {
    schema: TSchema;
    kind: 'write';
    /** Must verify the session AND domain permission on every request, even a
     * replay. Actor can only be produced by resolveActor, never request claims. */
    idempotency: { authorize: (...args: z.output<TSchema>) => Promise<Actor> };
    handler: (tx: ActorTransaction, ...args: z.output<TSchema>) => Promise<unknown>;
};

/** Temporary compatibility owned by the indicated domain stories. Remove each
 * entry when that domain declares its contracts; new domains require schemas. */
const legacyDomainOwners: Readonly<Record<string, string>> = {
    activities: 'Story 10.3', contacts: 'Story 5.2', theme: 'Story 4.5',
    goals: 'Epic 9', products: 'Story 5.5', 'price-lists': 'Story 5.5',
    dashboard: 'Story 10.1', leads: 'Story 5.4', pipeline: 'Epic 6',
    settings: 'Stories 4.4/4.5', reports: 'Story 10.2', customers: 'Story 5.1',
    proposals: 'Epic 7', sales: 'Epic 8', 'deal-room': 'Story 7.3',
    automations: 'Story 6.7',
};

/** Schemas belong in contracts/. The inferred tuple also types handler params. */
export function declareRpcOperation<TSchema extends z.ZodType<unknown[]>>(definition: OperationDefinition<TSchema>): RpcOperation {
    return {
        [operationBrand]: true,
        kind: definition.kind,
        async invoke(args, context) {
            const parsed = await definition.schema.safeParseAsync(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            if ('idempotency' in definition) {
                const key = idempotencyKeySchema.safeParse(context.request.headers.get('idempotency-key'));
                if (!key.success) throw new CrmApiError('CRM_VALIDATION', 'Informe uma Idempotency-Key válida.');
                const actor = await definition.idempotency.authorize(...parsed.data);
                return executeIdempotentRpc({ actor, operation: context.operation, key: key.data, args },
                    (tx) => definition.handler(tx, ...parsed.data), context.withActor);
            }
            return serializeRpcSuccess(await definition.handler(...parsed.data));
        },
    };
}

function legacyOperation(domain: string, handler: DomainRpcHandler): RpcOperation {
    const owner = Object.hasOwn(legacyDomainOwners, domain) ? legacyDomainOwners[domain] : undefined;
    return {
        [operationBrand]: true, kind: 'write', legacyOwner: owner,
        async invoke(args) {
            if (!owner) throw new CrmApiError('CRM_INTERNAL');
            return serializeRpcSuccess(await (handler as (...params: unknown[]) => Promise<unknown>)(...args));
        },
    };
}

function hasDatabaseDetails(error: unknown, seen = new Set<object>()): boolean {
    if (!error || typeof error !== 'object' || seen.has(error)) return false;
    seen.add(error);
    if ('details' in error || 'hint' in error) return true;
    if ('code' in error && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code)) return true;
    return 'cause' in error && hasDatabaseDetails(error.cause, seen);
}

function classifyError(error: unknown, legacy: boolean): CrmApiError {
    if (error instanceof EnvValidationError) return new CrmApiError('CRM_INTERNAL');
    if (hasDatabaseDetails(error)) return new CrmApiError('CRM_INTERNAL');
    if (error instanceof CrmApiError) return error;
    // Legacy business Errors are deliberately preserved until their owners port
    // them to typed errors. Plain database objects and modern errors stay private.
    if (legacy && error instanceof Error && error.message.trim()) {
        const status = 'status' in error ? error.status : undefined;
        const code = (Object.keys(CRM_ERRORS) as CrmErrorCode[]).find((key) => CRM_ERRORS[key].status === status);
        return new CrmApiError(code ?? 'CRM_VALIDATION', error.message);
    }
    return new CrmApiError('CRM_INTERNAL');
}

const NO_STORE = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' };
function respond(response: StoredRpcResponse): Response {
    return new Response(response.body, { status: response.status, headers: NO_STORE });
}
function failure(error: CrmApiError): Response {
    return respond(serializeRpcFailure(error));
}

async function parsePayload(request: Request) {
    if (!request.headers.get('content-type')?.includes('multipart/form-data')) {
        return rpcPayloadSchema.parse(await request.json());
    }
    const incoming = await request.formData();
    if (incoming.getAll('__op').length !== 1 || incoming.getAll('__args').length > 1) {
        throw new CrmApiError('CRM_VALIDATION');
    }
    const rawArgs = incoming.get('__args');
    if (rawArgs !== null && typeof rawArgs !== 'string') throw new CrmApiError('CRM_VALIDATION');
    const args: unknown = rawArgs ? JSON.parse(rawArgs) : [];
    const parsed = rpcPayloadSchema.parse({ op: incoming.get('__op'), args });
    const form = new FormData();
    for (const [key, value] of incoming) {
        if (key !== '__op' && key !== '__args') form.append(key, value);
    }
    return { op: parsed.op, args: [...parsed.args, form] };
}

export function createDomainRpcHandler(domain: string, registry: DomainRpcRegistry,
    options: { withActor?: typeof withActor } = {}) {
    return async function handleDomainRpcRequest(request: Request): Promise<Response> {
        if (request.method !== 'POST') return failure(new CrmApiError('CRM_METHOD_NOT_ALLOWED'));
        let payload;
        try {
            payload = await parsePayload(request);
        } catch {
            return failure(new CrmApiError('CRM_VALIDATION'));
        }
        const { op, args } = payload;
        if (!Object.hasOwn(registry, op)) return failure(new CrmApiError('CRM_NOT_FOUND'));
        const entry = registry[op];
        const operation = typeof entry === 'function' ? legacyOperation(domain, entry) : entry;
        try {
            if (operation.kind === 'write' && request.headers.get('origin') !== parseRpcEnv().SITE_URL) {
                return failure(new CrmApiError('CRM_FORBIDDEN_ORIGIN'));
            }
            return respond(await operation.invoke(args, { request, operation: `${domain}.${op}`, withActor: options.withActor ?? withActor }));
        } catch (error) {
            const classified = classifyError(error, !!operation.legacyOwner);
            if (classified.code === 'CRM_INTERNAL') logOperationalError(`api.${domain}.${op}`, error);
            return failure(classified);
        }
    };
}
