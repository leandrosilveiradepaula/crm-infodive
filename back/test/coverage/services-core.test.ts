import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
    createAdminClient: vi.fn(),
}));

vi.mock('../../src/lib/supabase/admin', () => ({
    createAdminClient: mocked.createAdminClient,
}));

import { createContactsService } from '../../src/services/ContactService';

const USER = '11111111-1111-4111-8111-111111111111';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACCOUNT_ID = '44444444-4444-4444-8444-444444444444';

interface QueryError {
    code?: string;
    message?: string;
}

interface QueryResult<T = unknown> {
    data: T;
    error: QueryError | null;
    count?: number | null;
}

interface RecordedCall {
    method: string;
    args: unknown[];
}

interface RecordedQuery {
    table: string;
    calls: RecordedCall[];
}

interface MockStorageBucket {
    upload: ReturnType<typeof vi.fn>;
    createSignedUrl: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
}

interface MockDb {
    from: ReturnType<typeof vi.fn>;
    rpc: ReturnType<typeof vi.fn>;
    storage: { from: ReturnType<typeof vi.fn> };
    bucket: MockStorageBucket;
    queries: RecordedQuery[];
    rpcCalls: Array<{ fn: string; params: Record<string, unknown> }>;
}

function createQueryBuilder(result: QueryResult, calls: RecordedCall[]) {
    const builder: Record<string, unknown> = {};
    const chainMethod = (method: string) =>
        vi.fn((...args: unknown[]) => {
            calls.push({ method, args });
            return builder;
        });

    for (const method of [
        'select',
        'insert',
        'update',
        'delete',
        'upsert',
        'eq',
        'neq',
        'in',
        'not',
        'order',
        'limit',
    ]) {
        builder[method] = chainMethod(method);
    }

    builder.single = vi.fn((...args: unknown[]) => {
        calls.push({ method: 'single', args });
        return Promise.resolve(result);
    });
    builder.maybeSingle = vi.fn((...args: unknown[]) => {
        calls.push({ method: 'maybeSingle', args });
        return Promise.resolve(result);
    });
    builder.then = <TResult1 = QueryResult, TResult2 = never>(
        onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) => Promise.resolve(result).then(onfulfilled, onrejected);

    return builder;
}

function setupMockDb(config: {
    tables?: Record<string, QueryResult[]>;
    rpc?: Record<string, QueryResult[]>;
    storageUpload?: QueryResult<unknown>;
    storageSignedUrl?: QueryResult<{ signedUrl: string } | null>;
    storageRemove?: QueryResult<unknown>;
} = {}): MockDb {
    const tableQueues = new Map<string, QueryResult[]>(
        Object.entries(config.tables ?? {}).map(([k, v]) => [k, [...v]]),
    );
    const rpcQueues = new Map<string, QueryResult[]>(
        Object.entries(config.rpc ?? {}).map(([k, v]) => [k, [...v]]),
    );
    const queries: RecordedQuery[] = [];
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];

    const from = vi.fn((table: string) => {
        const queue = tableQueues.get(table);
        if (!queue || queue.length === 0) {
            throw new Error(`Unexpected table query: ${table}`);
        }
        const nextResult = queue.shift() as QueryResult;
        const calls: RecordedCall[] = [];
        queries.push({ table, calls });
        return createQueryBuilder(nextResult, calls);
    });

    const rpc = vi.fn((fn: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn, params });
        const queue = rpcQueues.get(fn);
        if (!queue || queue.length === 0) {
            throw new Error(`Unexpected RPC call: ${fn}`);
        }
        return Promise.resolve(queue.shift() as QueryResult);
    });

    const bucket: MockStorageBucket = {
        upload: vi.fn().mockResolvedValue(config.storageUpload ?? { data: { path: 'ok' }, error: null }),
        createSignedUrl: vi.fn().mockResolvedValue(
            config.storageSignedUrl ?? { data: { signedUrl: 'https://storage.example/signed' }, error: null },
        ),
        remove: vi.fn().mockResolvedValue(config.storageRemove ?? { data: [], error: null }),
    };
    const storage = { from: vi.fn(() => bucket) };

    const client: MockDb = { from, rpc, storage, bucket, queries, rpcCalls };
    mocked.createAdminClient.mockReturnValue(client);
    return client;
}

describe('Core backend services coverage', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('ContactService', () => {
        it('rejects Operations mutations without touching the legacy Supabase RPC', async () => {
            const db = setupMockDb({});
            const service = createContactsService();
            const actor = { userId: USER, organizationId: ORG, role: 'operacoes' } as import('../../src/db/actor').Actor;
            await expect(service.create(actor, { account_id: ACCOUNT_ID, name: 'Contato Sintético' })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
            await expect(service.update(actor, {})).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
            await expect(service.remove(actor, {})).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
            expect(db.rpcCalls).toHaveLength(0);
        });
    });
});
