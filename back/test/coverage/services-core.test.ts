import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
    createAdminClient: vi.fn(),
}));

vi.mock('../../src/lib/supabase/admin', () => ({
    createAdminClient: mocked.createAdminClient,
}));

import { DocumentService } from '../../src/services/DocumentService';
import { DealService } from '../../src/services/DealService';
import { ProductService } from '../../src/services/ProductService';
import { ContactService } from '../../src/services/ContactService';
import { ActivityService } from '../../src/services/ActivityService';
import { ActivityRecommendationsService } from '../../src/services/ActivityRecommendationsService';
import { AssetService } from '../../src/services/AssetService';
import { ServiceContractService } from '../../src/services/ServiceContractService';
import { HandoverService } from '../../src/services/HandoverService';
import { ProposalService } from '../../src/services/ProposalService';
import type { Deal } from '../../src/contracts/deal';
import type { Product } from '../../src/contracts/product';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER_USER = '22222222-2222-4222-8222-222222222222';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ORG = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DEAL_ID = '33333333-3333-4333-8333-333333333333';
const ACCOUNT_ID = '44444444-4444-4444-8444-444444444444';
const CONTACT_ID = '55555555-5555-4555-8555-555555555555';
const DOC_ID = '66666666-6666-4666-8666-666666666666';
const PRODUCT_ID = '77777777-7777-4777-8777-777777777777';
const ACTIVITY_ID = '88888888-8888-4888-8888-888888888888';
const SUGGESTION_ID = '99999999-9999-4999-8999-999999999999';
const ASSET_ID = '12121212-1212-4212-8212-121212121212';
const CONTRACT_ID = '13131313-1313-4313-8313-131313131313';
const HANDOVER_ID = '14141414-1414-4414-8414-141414141414';
const PROPOSAL_ID = '15151515-1515-4515-8515-151515151515';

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

function hasEqCall(query: RecordedQuery, column: string, value: unknown): boolean {
    return query.calls.some((c) => c.method === 'eq' && c.args[0] === column && c.args[1] === value);
}

describe('Core backend services coverage', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('DocumentService', () => {
        it('maps contact entity ownership to table account_contacts when listing documents', async () => {
            const db = setupMockDb({
                tables: {
                    account_contacts: [{ data: { id: CONTACT_ID }, error: null }],
                    documents: [
                        {
                            data: [
                                {
                                    id: DOC_ID,
                                    organization_id: ORG,
                                    entity_type: 'contact',
                                    entity_id: CONTACT_ID,
                                    name: 'rg.pdf',
                                    created_at: '2026-11-20T10:00:00Z',
                                },
                            ],
                            error: null,
                        },
                    ],
                },
            });

            const docs = await DocumentService.getDocuments(USER, ORG, 'contact', CONTACT_ID);

            expect(docs).toHaveLength(1);
            expect(db.queries[0].table).toBe('account_contacts');
            expect(hasEqCall(db.queries[0], 'id', CONTACT_ID)).toBe(true);
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);
            expect(db.queries[1].table).toBe('documents');
            expect(hasEqCall(db.queries[1], 'entity_type', 'contact')).toBe(true);
            expect(hasEqCall(db.queries[1], 'entity_id', CONTACT_ID)).toBe(true);
            expect(hasEqCall(db.queries[1], 'organization_id', ORG)).toBe(true);
        });

        it('rejects cross-tenant contact lookup on account_contacts without reading documents', async () => {
            const db = setupMockDb({
                tables: {
                    account_contacts: [{ data: null, error: null }],
                },
            });

            await expect(
                DocumentService.getDocuments(USER, ORG, 'contact', CONTACT_ID),
            ).rejects.toThrow('Entidade não encontrada ou acesso negado.');
            expect(db.queries).toHaveLength(1);
            expect(db.queries[0].table).toBe('account_contacts');
        });

        it('merges account and linked deal documents sorted descending by created_at with source labels', async () => {
            setupMockDb({
                tables: {
                    accounts: [{ data: { id: ACCOUNT_ID }, error: null }],
                    documents: [
                        {
                            data: [
                                {
                                    id: 'doc-acc',
                                    organization_id: ORG,
                                    entity_type: 'account',
                                    entity_id: ACCOUNT_ID,
                                    name: 'contrato.pdf',
                                    created_at: '2026-11-10T10:00:00Z',
                                },
                            ],
                            error: null,
                        },
                        {
                            data: [
                                {
                                    id: 'doc-deal',
                                    organization_id: ORG,
                                    entity_type: 'deal',
                                    entity_id: DEAL_ID,
                                    name: 'proposta.pdf',
                                    created_at: '2026-11-20T10:00:00Z',
                                },
                            ],
                            error: null,
                        },
                    ],
                    deals: [{ data: [{ id: DEAL_ID, title: 'Expansão Cloud' }], error: null }],
                },
            });

            const docs = await DocumentService.getDocuments(USER, ORG, 'account', ACCOUNT_ID);

            expect(docs.map((d) => d.id)).toEqual(['doc-deal', 'doc-acc']);
            expect(docs[0].source_name).toBe('Oportunidade: Expansão Cloud');
            expect(docs[1].source_name).toBe('Vínculo: Cadastro');
        });

        it('denies upload via centralized RBAC when actor lacks documents:write permission', async () => {
            const db = setupMockDb({
                tables: {
                    profiles: [{ data: { role: 'support', status: 'active', organization_id: ORG }, error: null }],
                },
            });
            const buffer = new Uint8Array([1, 2, 3, 4]).buffer;

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'deal',
                    DEAL_ID,
                    { name: 'spec.pdf', type: 'application/pdf', size: 4, arrayBuffer: buffer },
                    {},
                ),
            ).rejects.toThrow('Operação não autorizada.');
            expect(db.storage.from).not.toHaveBeenCalled();
            expect(db.rpc).not.toHaveBeenCalled();
        });

        it('enforces deal owner check for vendedor without deals:view_all during upload', async () => {
            const db = setupMockDb({
                tables: {
                    profiles: [{ data: { role: 'vendedor', status: 'active', organization_id: ORG }, error: null }],
                    deals: [
                        { data: { id: DEAL_ID }, error: null },
                        { data: null, error: null },
                    ],
                },
            });
            const buffer = new Uint8Array([1, 2, 3]).buffer;

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'deal',
                    DEAL_ID,
                    { name: 'orcamento.pdf', type: 'application/pdf', size: 3, arrayBuffer: buffer },
                    {},
                ),
            ).rejects.toThrow('Oportunidade não encontrada ou acesso negado.');
            expect(hasEqCall(db.queries[2], 'owner_id', USER)).toBe(true);
            expect(db.storage.from).not.toHaveBeenCalled();
        });

        it('validates mime type, NF xml exception, size limits, and byteLength consistency', async () => {
            const smallBuf = new Uint8Array([1, 2, 3]).buffer;

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'deal',
                    DEAL_ID,
                    { name: 'script.js', type: 'application/javascript', size: 3, arrayBuffer: smallBuf },
                    {},
                ),
            ).rejects.toThrow('Tipo de arquivo não permitido.');

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'deal',
                    DEAL_ID,
                    { name: 'nfe.xml', type: 'application/xml', size: 3, arrayBuffer: smallBuf },
                    { category: 'outro' },
                ),
            ).rejects.toThrow('Tipo de arquivo não permitido.');

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'deal',
                    DEAL_ID,
                    { name: 'spec.pdf', type: 'application/pdf', size: 99, arrayBuffer: smallBuf },
                    {},
                ),
            ).rejects.toThrow('Arquivo inválido ou vazio.');

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'deal',
                    DEAL_ID,
                    { name: 'big.pdf', type: 'application/pdf', size: 25 * 1024 * 1024 + 1, arrayBuffer: new ArrayBuffer(25 * 1024 * 1024 + 1) },
                    {},
                ),
            ).rejects.toThrow('Arquivo muito grande. Máximo permitido: 25 MB');
        });

        it('sanitizes filename, reserves storage intent, uploads, and attaches document metadata', async () => {
            const db = setupMockDb({
                tables: {
                    profiles: [{ data: { role: 'admin', status: 'active', organization_id: ORG }, error: null }],
                    deals: [{ data: { id: DEAL_ID }, error: null }],
                },
                rpc: {
                    crm_reserve_storage_upload: [{ data: { success: true, id: 'intent-1' }, error: null }],
                    crm_attach_document: [
                        {
                            data: {
                                id: DOC_ID,
                                organization_id: ORG,
                                entity_type: 'deal',
                                entity_id: DEAL_ID,
                                name: 'nota fiscal #1 (final).xml',
                            },
                            error: null,
                        },
                    ],
                },
            });
            const buffer = new Uint8Array([10, 20, 30]).buffer;

            const created = await DocumentService.uploadDocument(
                USER,
                ORG,
                'deal',
                DEAL_ID,
                { name: 'nota fiscal #1 (final).xml', type: 'application/xml', size: 3, arrayBuffer: buffer },
                { category: 'nf', description: 'NF emitida' },
            );

            expect(created.id).toBe(DOC_ID);
            const reserveParams = db.rpcCalls[0].params;
            const path = String(reserveParams.p_path);
            expect(path.startsWith(`${ORG}/deal/${DEAL_ID}/`)).toBe(true);
            expect(path).toContain('nota_fiscal__1__final_.xml');
            expect(db.bucket.upload).toHaveBeenCalledWith(path, buffer, {
                contentType: 'application/xml',
                upsert: false,
            });
            expect(db.rpcCalls[1].fn).toBe('crm_attach_document');
        });

        it('queues orphan cleanup on definite DB rejection after storage upload, but not on ambiguous failures', async () => {
            const dbDefinite = setupMockDb({
                tables: {
                    profiles: [{ data: { role: 'admin', status: 'active', organization_id: ORG }, error: null }],
                    accounts: [{ data: { id: ACCOUNT_ID }, error: null }],
                },
                rpc: {
                    crm_reserve_storage_upload: [{ data: { success: true, id: 'intent-def' }, error: null }],
                    crm_attach_document: [{ data: null, error: { code: 'P0001', message: 'rejected' } }],
                    crm_abandon_storage_upload: [{ data: { success: true }, error: null }],
                },
            });
            const buf = new Uint8Array([1, 2]).buffer;

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'account',
                    ACCOUNT_ID,
                    { name: 'doc.pdf', type: 'application/pdf', size: 2, arrayBuffer: buf },
                    {},
                ),
            ).rejects.toThrow('Documento não confirmado.');
            expect(dbDefinite.rpcCalls.map((c) => c.fn)).toContain('crm_abandon_storage_upload');

            const dbAmbiguous = setupMockDb({
                tables: {
                    profiles: [{ data: { role: 'admin', status: 'active', organization_id: ORG }, error: null }],
                    accounts: [{ data: { id: ACCOUNT_ID }, error: null }],
                },
                rpc: {
                    crm_reserve_storage_upload: [{ data: { success: true, id: 'intent-amb' }, error: null }],
                    crm_attach_document: [{ data: null, error: { message: 'network timeout' } }],
                },
            });

            await expect(
                DocumentService.uploadDocument(
                    USER,
                    ORG,
                    'account',
                    ACCOUNT_ID,
                    { name: 'doc.pdf', type: 'application/pdf', size: 2, arrayBuffer: buf },
                    {},
                ),
            ).rejects.toThrow('Documento não confirmado.');
            expect(dbAmbiguous.rpcCalls.map((c) => c.fn)).not.toContain('crm_abandon_storage_upload');
        });

        it('validates contact ownership on account_contacts and rejects tampered paths in getSignedUrl', async () => {
            const db = setupMockDb({
                tables: {
                    documents: [
                        {
                            data: {
                                file_path: `${ORG}/contact/${CONTACT_ID}/abc-id.pdf`,
                                entity_type: 'contact',
                                entity_id: CONTACT_ID,
                            },
                            error: null,
                        },
                    ],
                    account_contacts: [{ data: { id: CONTACT_ID }, error: null }],
                },
                storageSignedUrl: { data: { signedUrl: 'https://signed.example/contact-doc' }, error: null },
            });

            const signed = await DocumentService.getSignedUrl(USER, ORG, DOC_ID);
            expect(signed).toBe('https://signed.example/contact-doc');
            expect(db.queries[1].table).toBe('account_contacts');

            setupMockDb({
                tables: {
                    documents: [
                        {
                            data: {
                                file_path: `${OTHER_ORG}/deal/${DEAL_ID}/escape.pdf`,
                                entity_type: 'deal',
                                entity_id: DEAL_ID,
                            },
                            error: null,
                        },
                    ],
                },
            });
            await expect(DocumentService.getSignedUrl(USER, ORG, DOC_ID)).rejects.toThrow('Vínculo do arquivo inválido.');
        });

        it('detaches document atomically, cleans up storage, and tracks pending cleanup on storage errors', async () => {
            const validPath = `${ORG}/deal/${DEAL_ID}/file.pdf`;
            const dbOk = setupMockDb({
                rpc: {
                    crm_detach_document_atomic: [{ data: { success: true, file_path: validPath, removed: false }, error: null }],
                    crm_ack_document_cleanup: [{ data: { success: true }, error: null }],
                },
            });

            const resOk = await DocumentService.deleteDocument(USER, ORG, DOC_ID);
            expect(resOk).toEqual({ success: true, cleanupPending: false });
            expect(dbOk.bucket.remove).toHaveBeenCalledWith([validPath]);

            setupMockDb({
                rpc: {
                    crm_detach_document_atomic: [{ data: { success: true, file_path: validPath, removed: false }, error: null }],
                },
                storageRemove: { data: null, error: { message: 'storage down' } },
            });
            const resPending = await DocumentService.deleteDocument(USER, ORG, DOC_ID);
            expect(resPending).toEqual({ success: true, cleanupPending: true });

            setupMockDb({
                rpc: {
                    crm_detach_document_atomic: [{ data: { success: true, file_path: `${OTHER_ORG}/deal/${DEAL_ID}/x.pdf` }, error: null }],
                },
            });
            await expect(DocumentService.deleteDocument(USER, ORG, DOC_ID)).rejects.toThrow(
                'Exclusão do documento não confirmada.',
            );
        });
    });

    describe('DealService', () => {
        it('scopes getPipelineData by organization and applies owner_id filter for non-admin/manager roles', async () => {
            const db = setupMockDb({
                tables: {
                    profiles: [
                        { data: { role: 'vendedor', status: 'active' }, error: null },
                        { data: [{ id: USER, full_name: 'Ana Silva', avatar_url: null, commission_rules: null }], error: null },
                    ],
                    deals: [
                        {
                            data: [
                                {
                                    id: DEAL_ID,
                                    title: 'Projeto Firewall',
                                    owner_id: USER,
                                    company: 'Fallback',
                                    account_data: { id: ACCOUNT_ID, name: 'Acme Corp' },
                                    deal_products: [],
                                },
                            ],
                            error: null,
                        },
                    ],
                    accounts: [
                        { data: [{ id: 'dist-1', name: 'DistriX' }], error: null },
                        { data: [{ id: ACCOUNT_ID, name: 'Acme Corp' }], error: null },
                    ],
                },
            });

            const pipeline = await DealService.getPipelineData(USER, ORG);

            expect(pipeline.deals).toHaveLength(1);
            expect(pipeline.deals[0].owner).toBe('Ana Silva');
            expect(pipeline.deals[0].company).toBe('Acme Corp');
            expect(pipeline.distributors).toHaveLength(1);
            expect(pipeline.allAccounts).toHaveLength(1);
            const dealQuery = db.queries.find((q) => q.table === 'deals');
            expect(dealQuery).toBeDefined();
            expect(hasEqCall(dealQuery!, 'organization_id', ORG)).toBe(true);
            expect(hasEqCall(dealQuery!, 'owner_id', USER)).toBe(true);
        });

        it('allows admin in getPipelineData to read all org deals without owner_id restriction', async () => {
            const db = setupMockDb({
                tables: {
                    profiles: [
                        { data: { role: 'admin', status: 'active' }, error: null },
                        { data: [], error: null },
                    ],
                    deals: [{ data: [], error: null }],
                    accounts: [
                        { data: [], error: null },
                        { data: [], error: null },
                    ],
                },
            });

            await DealService.getPipelineData(USER, ORG);
            const dealQuery = db.queries.find((q) => q.table === 'deals');
            expect(dealQuery).toBeDefined();
            expect(hasEqCall(dealQuery!, 'organization_id', ORG)).toBe(true);
            expect(hasEqCall(dealQuery!, 'owner_id', USER)).toBe(false);
        });

        it('creates deals scoped to org while blocking won/lost initial stages and cross-tenant accounts', async () => {
            await expect(
                DealService.createDeal(USER, ORG, { title: 'Test', company: 'Acme', stage: 'won' }),
            ).rejects.toThrow('Use o fluxo de fechamento da oportunidade.');

            setupMockDb({
                tables: {
                    profiles: [{ data: { full_name: 'Suporte', role: 'support', status: 'active' }, error: null }],
                },
            });
            await expect(
                DealService.createDeal(USER, ORG, { title: 'Test', company: 'Acme' }),
            ).rejects.toThrow('Operação não autorizada.');

            setupMockDb({
                tables: {
                    profiles: [{ data: { full_name: 'Ana', role: 'vendedor', status: 'active' }, error: null }],
                    accounts: [{ data: null, error: null }],
                },
            });
            await expect(
                DealService.createDeal(USER, ORG, { title: 'Test', account_id: ACCOUNT_ID }),
            ).rejects.toThrow('Cliente não encontrado ou acesso negado.');

            const db = setupMockDb({
                tables: {
                    profiles: [{ data: { full_name: 'Ana', role: 'vendedor', status: 'active' }, error: null }],
                    accounts: [{ data: { id: ACCOUNT_ID, name: 'acme ltda' }, error: null }],
                    deals: [
                        {
                            data: {
                                id: DEAL_ID,
                                title: 'Nova Rede',
                                account_id: ACCOUNT_ID,
                                organization_id: ORG,
                                owner_id: USER,
                                stage: 'qualification',
                            },
                            error: null,
                        },
                    ],
                },
            });

            const created = await DealService.createDeal(USER, ORG, {
                title: 'nova rede',
                account_id: ACCOUNT_ID,
                value: 15000,
                probability: 40,
            });
            expect(created.id).toBe(DEAL_ID);
            const insertCall = db.queries.find((q) => q.table === 'deals')?.calls.find((c) => c.method === 'insert');
            const rows = insertCall?.args[0] as Array<Record<string, unknown>>;
            expect(rows[0].organization_id).toBe(ORG);
            expect(rows[0].owner_id).toBe(USER);
        });

        it('updates, deletes, and duplicates deals via atomic org-scoped RPCs', async () => {
            await expect(
                DealService.updateDeal(USER, DEAL_ID, ORG, {} as Partial<Deal>),
            ).rejects.toThrow('Nenhum campo válido para alterar.');

            const db = setupMockDb({
                rpc: {
                    crm_update_deal_atomic: [{ data: { id: DEAL_ID, title: 'Atualizada', stage: 'proposal' }, error: null }],
                    crm_delete_empty_record: [{ data: { success: true, id: DEAL_ID }, error: null }],
                    crm_duplicate_deal_atomic: [
                        { data: { success: true, deal: { id: 'deal-copy', title: 'Atualizada (Cópia)' } }, error: null },
                    ],
                },
            });

            const updated = await DealService.updateDeal(USER, DEAL_ID, ORG, {
                title: 'atualizada',
                stage: 'proposal',
                description: '',
                id: 'ignored-id',
            });
            expect(updated.id).toBe(DEAL_ID);
            expect(db.rpcCalls[0].params.p_org).toBe(ORG);
            expect(db.rpcCalls[0].params.p_updates).toEqual({
                title: 'Atualizada',
                stage: 'proposal',
                description: null,
            });

            const deleted = await DealService.deleteDeal(USER, DEAL_ID, ORG);
            expect(deleted).toBe(true);
            expect(db.rpcCalls[1].params).toEqual({
                p_org: ORG,
                p_actor: USER,
                p_kind: 'deal',
                p_id: DEAL_ID,
            });

            const duplicated = await DealService.duplicateDeal(USER, DEAL_ID, ORG);
            expect(duplicated.id).toBe('deal-copy');
            expect(db.rpcCalls[2].params).toEqual({
                p_org: ORG,
                p_actor: USER,
                p_deal: DEAL_ID,
            });
        });
    });

    describe('ProductService', () => {
        it('returns org-scoped products and rejects truncated or cross-tenant rows', async () => {
            const db = setupMockDb({
                tables: {
                    products: [
                        {
                            data: [{ id: PRODUCT_ID, organization_id: ORG, name: 'Switch 24P', sku: 'SW-24' }],
                            count: 1,
                            error: null,
                        },
                    ],
                },
            });
            const list = await ProductService.getProducts(USER, ORG);
            expect(list).toHaveLength(1);
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);

            setupMockDb({
                tables: {
                    products: [
                        {
                            data: [{ id: PRODUCT_ID, organization_id: OTHER_ORG, name: 'Leaked', sku: 'LEAK' }],
                            count: 1,
                            error: null,
                        },
                    ],
                },
            });
            await expect(ProductService.getProducts(USER, ORG)).rejects.toThrow('Catálogo indisponível.');
        });

        it('creates, updates, deletes, and duplicates products with validation and duplicate-SKU handling', async () => {
            const invalid = await ProductService.createProduct(USER, ORG, {
                name: 'Switch',
                brand: 'Cisco',
                sku: 'SW-1',
                price: 999,
            } as Partial<Product>);
            expect(invalid).toEqual({ success: false, error: 'Campos do produto inválidos.' });

            const dbCreate = setupMockDb({
                tables: {
                    products: [
                        { data: { id: PRODUCT_ID, organization_id: ORG, name: 'Switch', sku: 'SW-1' }, error: null },
                        { data: null, error: { code: '23505', message: 'products_sku_key' } },
                    ],
                },
            });
            const created = await ProductService.createProduct(USER, ORG, {
                name: 'Switch',
                brand: 'Cisco',
                sku: 'SW-1',
            });
            expect(created.success).toBe(true);
            expect(dbCreate.queries[0].table).toBe('products');

            const dupSku = await ProductService.createProduct(USER, ORG, {
                name: 'Switch',
                brand: 'Cisco',
                sku: 'SW-1',
            });
            expect(dupSku).toEqual({ success: false, error: 'Este SKU já está cadastrado.' });

            const dbMutate = setupMockDb({
                tables: {
                    products: [
                        { data: { id: PRODUCT_ID, organization_id: ORG }, error: null },
                        { data: { id: PRODUCT_ID, organization_id: ORG }, error: null },
                        {
                            data: {
                                id: PRODUCT_ID,
                                organization_id: ORG,
                                name: 'Switch',
                                category: 'Hardware',
                                subcategory: null,
                                brand: 'Cisco',
                                description: 'Core',
                                sku: 'SW-1',
                                icon: 'Server',
                                price: 100,
                                cost: 50,
                                show_sku_on_proposal: true,
                            },
                            error: null,
                        },
                        {
                            data: {
                                id: 'prod-copy',
                                organization_id: ORG,
                                name: 'Switch (Cópia)',
                                sku: 'SW-1-COPY-1234',
                            },
                            error: null,
                        },
                    ],
                },
            });

            const updated = await ProductService.updateProduct(USER, PRODUCT_ID, ORG, { name: 'Switch Pro' });
            expect(updated).toEqual({ success: true });
            expect(hasEqCall(dbMutate.queries[0], 'organization_id', ORG)).toBe(true);

            const deleted = await ProductService.deleteProduct(USER, PRODUCT_ID, ORG);
            expect(deleted).toEqual({ success: true });
            expect(hasEqCall(dbMutate.queries[1], 'organization_id', ORG)).toBe(true);

            const duplicated = await ProductService.duplicateProduct(USER, ORG, PRODUCT_ID);
            expect(duplicated.success).toBe(true);
            expect(hasEqCall(dbMutate.queries[2], 'organization_id', ORG)).toBe(true);
        });
    });

    describe('ContactService', () => {
        it('lists org-scoped contacts from account_contacts and supports optional accountId filter', async () => {
            const db = setupMockDb({
                tables: {
                    account_contacts: [
                        { data: [{ id: CONTACT_ID, name: 'Carlos Lima', organization_id: ORG }], error: null },
                        { data: [{ id: CONTACT_ID, account_id: ACCOUNT_ID, name: 'Carlos Lima' }], error: null },
                    ],
                },
            });

            const res = await ContactService.getContacts(USER, ORG);
            expect(res.error).toBeNull();
            expect(res.contacts).toHaveLength(1);
            expect(db.queries[0].table).toBe('account_contacts');
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);

            const accountContacts = await ContactService.getAccountContacts(USER, ORG, ACCOUNT_ID);
            expect(accountContacts).toHaveLength(1);
            expect(hasEqCall(db.queries[1], 'account_id', ACCOUNT_ID)).toBe(true);
        });

        it('creates, updates, and deletes contacts via crm_mutate_contact_atomic with tenant verification', async () => {
            const db = setupMockDb({
                rpc: {
                    crm_mutate_contact_atomic: [
                        {
                            data: {
                                success: true,
                                id: CONTACT_ID,
                                contact: { id: CONTACT_ID, organization_id: ORG, name: 'Maria Souza' },
                            },
                            error: null,
                        },
                        {
                            data: {
                                success: true,
                                id: CONTACT_ID,
                                contact: { id: CONTACT_ID, organization_id: ORG, name: 'Maria Silva' },
                            },
                            error: null,
                        },
                        { data: { success: true, id: CONTACT_ID }, error: null },
                        {
                            data: {
                                success: true,
                                id: CONTACT_ID,
                                contact: { id: CONTACT_ID, organization_id: OTHER_ORG, name: 'Tenant Leak' },
                            },
                            error: null,
                        },
                    ],
                },
            });

            const created = await ContactService.createContact(USER, ORG, {
                name: 'maria souza',
                account_id: '',
                mobile_phone: '11999998888',
            });
            expect(created.success).toBe(true);
            expect(db.rpcCalls[0].params.p_mode).toBe('create');
            expect((db.rpcCalls[0].params.p_fields as Record<string, unknown>).account_id).toBeNull();

            const updated = await ContactService.updateContact(USER, CONTACT_ID, ORG, { name: 'maria silva' });
            expect(updated.success).toBe(true);
            expect(db.rpcCalls[1].params.p_mode).toBe('update');

            const deleted = await ContactService.deleteContact(USER, CONTACT_ID, ORG);
            expect(deleted.success).toBe(true);
            expect(db.rpcCalls[2].params.p_mode).toBe('delete');

            const crossTenant = await ContactService.createContact(USER, ORG, { name: 'Leak' });
            expect(crossTenant.success).toBe(false);
        });
    });

    describe('ActivityService & ActivityRecommendationsService', () => {
        it('enriches org-scoped activities with dealTitle and customerName and supports CRUD', async () => {
            const db = setupMockDb({
                tables: {
                    activities: [
                        {
                            data: [
                                {
                                    id: ACTIVITY_ID,
                                    title: 'Ligar cliente',
                                    dueDate: '2026-12-10',
                                    dueTime: '14:00',
                                    assignedTo: USER,
                                    deal_id: DEAL_ID,
                                    account_id: ACCOUNT_ID,
                                    status: 'pending',
                                    priority: 'high',
                                },
                            ],
                            error: null,
                        },
                        { data: { id: ACTIVITY_ID, title: 'Follow Up', organization_id: ORG }, error: null },
                        { data: null, error: null },
                        { data: null, error: null },
                    ],
                    deals: [{ data: [{ id: DEAL_ID, title: 'Projeto Alpha' }], error: null }],
                    accounts: [{ data: [{ id: ACCOUNT_ID, name: 'Beta Tech' }], error: null }],
                },
            });

            const activities = await ActivityService.getActivities(USER, ORG);
            expect(activities).toHaveLength(1);
            expect(activities[0].dealTitle).toBe('Projeto Alpha');
            expect(activities[0].customerName).toBe('Beta Tech');
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);
            expect(hasEqCall(db.queries[1], 'organization_id', ORG)).toBe(true);
            expect(hasEqCall(db.queries[2], 'organization_id', ORG)).toBe(true);

            const created = await ActivityService.createActivity(USER, ORG, {
                title: 'follow up',
                type: 'call',
                dealId: DEAL_ID,
                customerId: ACCOUNT_ID,
            });
            expect(created.id).toBe(ACTIVITY_ID);

            expect(await ActivityService.updateActivity(USER, ACTIVITY_ID, ORG, { status: 'completed' })).toBe(true);
            expect(await ActivityService.deleteActivity(USER, ACTIVITY_ID, ORG)).toBe(true);
        });

        it('validates ActivityRecommendationsService workspace recommendations and resolves accept/dismiss receipts', async () => {
            await expect(ActivityRecommendationsService.workspace(USER, ORG, 'not-a-uuid')).rejects.toThrow('Oportunidade inválida.');

            setupMockDb({
                rpc: {
                    crm_activity_recommendations: [
                        {
                            data: {
                                success: true,
                                source: 'commercial_rules_v1',
                                can_manage: true,
                                count: 1,
                                created: 1,
                                suggestions: [
                                    {
                                        id: SUGGESTION_ID,
                                        organization_id: ORG,
                                        deal_id: DEAL_ID,
                                        deal_title: 'Projeto Alpha',
                                        company: 'Beta Tech',
                                        rule_code: 'stagnant_stage',
                                        type: 'task',
                                        status: 'pending',
                                        priority: 'high',
                                        title: 'Retomar contato',
                                        description: 'Sem movimento há 10 dias',
                                        reasoning: 'Etapa estagnada',
                                        suggested_due_date: '2026-12-12',
                                        created_at: '2026-12-01T10:00:00Z',
                                        expires_at: '2026-12-15T10:00:00Z',
                                    },
                                ],
                            },
                            error: null,
                        },
                    ],
                    crm_resolve_activity_recommendation: [
                        {
                            data: {
                                success: true,
                                id: SUGGESTION_ID,
                                status: 'accepted',
                                activity_id: ACTIVITY_ID,
                                replayed: false,
                            },
                            error: null,
                        },
                        {
                            data: {
                                success: true,
                                id: SUGGESTION_ID,
                                status: 'dismissed',
                                activity_id: null,
                                replayed: false,
                            },
                            error: null,
                        },
                    ],
                },
            });

            const ws = await ActivityRecommendationsService.workspace(USER, ORG, DEAL_ID, true);
            expect(ws.source).toBe('commercial_rules_v1');
            expect(ws.canManage).toBe(true);
            expect(ws.suggestions).toHaveLength(1);
            expect(ws.suggestions[0].dealId).toBe(DEAL_ID);

            const accepted = await ActivityRecommendationsService.acceptSuggestion(USER, ORG, SUGGESTION_ID);
            expect(accepted).toEqual({
                success: true,
                id: SUGGESTION_ID,
                status: 'accepted',
                activityId: ACTIVITY_ID,
                replayed: false,
            });

            const dismissed = await ActivityRecommendationsService.dismissSuggestion(USER, ORG, SUGGESTION_ID);
            expect(dismissed.status).toBe('dismissed');
        });
    });

    describe('AssetService & ServiceContractService', () => {
        it('enforces tenant scoping, column whitelisting, and validation in AssetService', async () => {
            await expect(
                AssetService.createAsset(USER, ORG, { account_id: ACCOUNT_ID, manufacturer: 'Dell' }),
            ).rejects.toThrow('Campos obrigatórios do ativo não informados.');

            const db = setupMockDb({
                tables: {
                    customer_assets: [
                        { data: [{ id: ASSET_ID, organization_id: ORG, manufacturer: 'Dell', name_model: 'R750' }], error: null },
                        { data: [{ id: ASSET_ID, organization_id: OTHER_ORG }], error: null },
                        { data: { id: ASSET_ID, organization_id: ORG, manufacturer: 'Dell', name_model: 'R750' }, error: null },
                        { data: { id: ASSET_ID, organization_id: ORG, status: 'retired' }, error: null },
                        { data: { id: ASSET_ID }, error: null },
                    ],
                },
            });

            const assets = await AssetService.getAssets(USER, ORG, ACCOUNT_ID);
            expect(assets).toHaveLength(1);
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);
            expect(hasEqCall(db.queries[0], 'account_id', ACCOUNT_ID)).toBe(true);

            await expect(AssetService.getAssets(USER, ORG)).rejects.toThrow('Consulta de pós-venda não confirmada.');

            const created = await AssetService.createAsset(USER, ORG, {
                account_id: ACCOUNT_ID,
                manufacturer: 'Dell',
                name_model: 'R750',
            });
            expect(created.id).toBe(ASSET_ID);

            await AssetService.updateAsset(USER, ORG, ASSET_ID, {
                status: 'retired',
                serial_number_or_key: '',
                organization_id: OTHER_ORG,
            });
            const updateCall = db.queries[3].calls.find((c) => c.method === 'update');
            expect(updateCall?.args[0]).toEqual({ status: 'retired', serial_number_or_key: null });

            expect(await AssetService.deleteAsset(USER, ORG, ASSET_ID)).toBe(true);
        });

        it('enforces tenant scoping, column whitelisting, and validation in ServiceContractService', async () => {
            await expect(
                ServiceContractService.createContract(USER, ORG, { account_id: ACCOUNT_ID }),
            ).rejects.toThrow('Campos obrigatórios do contrato de serviço não informados.');

            const db = setupMockDb({
                tables: {
                    service_contracts: [
                        { data: [{ id: CONTRACT_ID, organization_id: ORG, title: 'SLA 24x7' }], error: null },
                        { data: [{ id: CONTRACT_ID, organization_id: OTHER_ORG, title: 'Leak' }], error: null },
                        { data: { id: CONTRACT_ID, organization_id: ORG, title: 'SLA 24x7' }, error: null },
                        { data: { id: CONTRACT_ID, organization_id: ORG, status: 'pending_renewal' }, error: null },
                        { data: { id: CONTRACT_ID }, error: null },
                    ],
                },
            });

            const list = await ServiceContractService.getContracts(USER, ORG, ACCOUNT_ID);
            expect(list).toHaveLength(1);
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);

            await expect(ServiceContractService.getContracts(USER, ORG)).rejects.toThrow(
                'Consulta de pós-venda não confirmada.',
            );

            const created = await ServiceContractService.createContract(USER, ORG, {
                account_id: ACCOUNT_ID,
                title: 'SLA 24x7',
            });
            expect(created.id).toBe(CONTRACT_ID);

            await ServiceContractService.updateContract(USER, ORG, CONTRACT_ID, {
                status: 'pending_renewal',
                coverage_details: '',
                organization_id: OTHER_ORG,
            });
            const updateCall = db.queries[3].calls.find((c) => c.method === 'update');
            expect(updateCall?.args[0]).toEqual({ status: 'pending_renewal', coverage_details: null });

            expect(await ServiceContractService.deleteContract(USER, ORG, CONTRACT_ID)).toBe(true);
        });
    });

    describe('HandoverService & ProposalService', () => {
        it('reads, creates, and updates handovers scoped by organization and handles PGRST116 as null', async () => {
            const db = setupMockDb({
                tables: {
                    project_handovers: [
                        { data: null, error: { code: 'PGRST116', message: 'No rows' } },
                        { data: null, error: { code: '50000', message: 'db crash' } },
                        { data: { id: HANDOVER_ID, deal_id: DEAL_ID, status: 'pending', checklist_data: {} }, error: null },
                        { data: { id: HANDOVER_ID, deal_id: DEAL_ID, status: 'completed', checklist_data: { kickoff: true } }, error: null },
                    ],
                },
            });

            expect(await HandoverService.getHandover(USER, DEAL_ID, ORG)).toBeNull();
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);

            await expect(HandoverService.getHandover(USER, DEAL_ID, ORG)).rejects.toThrow(
                'Não foi possível carregar os dados de passagem.',
            );

            const created = await HandoverService.createHandover(USER, ORG, {
                deal_id: DEAL_ID,
                technical_lead_id: OTHER_USER,
            });
            expect(created.id).toBe(HANDOVER_ID);

            const updated = await HandoverService.updateHandover(USER, HANDOVER_ID, ORG, {
                status: 'completed',
                checklist_data: { kickoff: true },
            });
            expect(updated.status).toBe('completed');
            expect(hasEqCall(db.queries[3], 'organization_id', ORG)).toBe(true);
        });

        it('applies content_json ?? content fallback in ProposalService and guards lifecycle RPCs', async () => {
            setupMockDb({
                tables: {
                    proposals: [
                        {
                            data: [
                                {
                                    id: PROPOSAL_ID,
                                    deal_id: DEAL_ID,
                                    organization_id: ORG,
                                    title: 'Proposta Moderna',
                                    content_json: { aiSummary: 'From content_json' },
                                    content: { aiSummary: 'Ignored legacy' },
                                    created_at: '2026-12-01T10:00:00Z',
                                    updated_at: '2026-12-01T11:00:00Z',
                                },
                                {
                                    id: 'prop-legacy',
                                    deal_id: DEAL_ID,
                                    organization_id: ORG,
                                    title: 'Proposta Legada',
                                    content_json: null,
                                    content: { aiSummary: 'From legacy content' },
                                    created_at: '2026-11-01T10:00:00Z',
                                    updated_at: '2026-11-01T11:00:00Z',
                                },
                            ],
                            error: null,
                        },
                    ],
                },
            });

            const proposals = await ProposalService.fetchProposals(USER, DEAL_ID, ORG);
            expect(proposals).toHaveLength(2);
            expect(proposals[0].content).toEqual({ aiSummary: 'From content_json' });
            expect(proposals[1].content).toEqual({ aiSummary: 'From legacy content' });

            await expect(
                ProposalService.createProposal(USER, ORG, { title: 'Direta', status: 'sent' }),
            ).rejects.toThrow('Crie um rascunho antes de emitir a proposta.');

            const dbRpc = setupMockDb({
                rpc: {
                    crm_create_proposal_draft: [
                        {
                            data: {
                                id: PROPOSAL_ID,
                                number: 'PROP-001',
                                status: 'draft',
                                organization_id: ORG,
                                deal_id: DEAL_ID,
                                content_json: null,
                                content: { aiSummary: 'Draft fallback' },
                                created_at: '2026-12-02T10:00:00Z',
                                updated_at: '2026-12-02T10:00:00Z',
                            },
                            error: null,
                        },
                    ],
                    crm_update_proposal_lifecycle: [
                        {
                            data: {
                                id: PROPOSAL_ID,
                                organization_id: ORG,
                                deal_id: DEAL_ID,
                                status: 'sent',
                                allow_signature: true,
                                content_json: { aiSummary: 'Lifecycle json' },
                                created_at: '2026-12-02T10:00:00Z',
                                updated_at: '2026-12-02T12:00:00Z',
                                sent_at: '2026-12-02T12:00:00Z',
                            },
                            error: null,
                        },
                    ],
                    crm_delete_draft_proposal: [{ data: { success: true, id: PROPOSAL_ID }, error: null }],
                },
            });

            const draft = await ProposalService.createProposal(USER, ORG, {
                dealId: DEAL_ID,
                title: 'Rascunho',
                content: { aiSummary: 'Draft fallback' },
            });
            expect(draft.content).toEqual({ aiSummary: 'Draft fallback' });
            expect(draft.dealId).toBe(DEAL_ID);

            const updated = await ProposalService.updateProposal(USER, PROPOSAL_ID, ORG, {
                status: 'sent',
                allow_signature: true,
                title: 'Ignored non-lifecycle field',
            });
            expect(updated.status).toBe('sent');
            expect(updated.content).toEqual({ aiSummary: 'Lifecycle json' });
            expect(dbRpc.rpcCalls[1].params.p_updates).toEqual({ status: 'sent', allow_signature: true });

            expect(await ProposalService.deleteProposal(USER, PROPOSAL_ID, ORG)).toBe(true);
        });
    });
});
