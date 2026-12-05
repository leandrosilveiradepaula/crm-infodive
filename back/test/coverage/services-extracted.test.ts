import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
    createAdminClient: vi.fn(),
    requireSessionContext: vi.fn(),
    requirePermission: vi.fn(),
    requireAuditedAdminAction: vi.fn(),
}));

vi.mock('../../src/lib/supabase/admin', () => ({
    createAdminClient: mocked.createAdminClient,
}));
vi.mock('../../src/lib/auth-server', () => ({
    requireSessionContext: mocked.requireSessionContext,
}));
vi.mock('../../src/lib/server-authorization', () => ({
    requirePermission: mocked.requirePermission,
}));
vi.mock('../../src/lib/admin-audit', () => ({
    requireAuditedAdminAction: mocked.requireAuditedAdminAction,
}));

import * as GoalsCommissionsService from '../../src/services/GoalsCommissionsService';
import * as PriceListService from '../../src/services/PriceListService';
import * as IntegrationService from '../../src/services/IntegrationService';
import { getLeaderboard } from '../../src/services/GamificationService';
import { getAuditLogs, createAuditLog } from '../../src/services/AuditService';
import { getOrCreateDealRoom } from '../../src/services/DealRoomService';
import { fetchPublicRoomData } from '../../src/services/PublicDealRoomService';
import * as ThemeService from '../../src/services/ThemeService';
import type { UserGoalData } from '../../src/contracts/goal';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER_USER = '22222222-2222-4222-8222-222222222222';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEAL_ID = '33333333-3333-4333-8333-333333333333';
const BATCH_ID = '44444444-4444-4444-8444-444444444444';
const PRODUCT_ID = '55555555-5555-4555-8555-555555555555';
const REQUEST_ID = '66666666-6666-4666-8666-666666666666';
const INTEGRATION_ID = '77777777-7777-4777-8777-777777777777';
const API_KEY_ID = '88888888-8888-4888-8888-888888888888';
const WEBHOOK_ID = '99999999-9999-4999-8999-999999999999';
const SCENARIO_ID = '12121212-1212-4212-8212-121212121212';
const CAMPAIGN_ID = '13131313-1313-4313-8313-131313131313';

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

interface MockDb {
    from: ReturnType<typeof vi.fn>;
    rpc: ReturnType<typeof vi.fn>;
    queries: RecordedQuery[];
    rpcCalls: Array<{ fn: string; params: Record<string, unknown> }>;
}

function createQueryBuilder(result: QueryResult | Error, calls: RecordedCall[]) {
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

    const resolve = (): Promise<QueryResult> =>
        result instanceof Error ? Promise.reject(result) : Promise.resolve(result);

    builder.single = vi.fn((...args: unknown[]) => {
        calls.push({ method: 'single', args });
        return resolve();
    });
    builder.maybeSingle = vi.fn((...args: unknown[]) => {
        calls.push({ method: 'maybeSingle', args });
        return resolve();
    });
    builder.then = <TResult1 = QueryResult, TResult2 = never>(
        onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) => resolve().then(onfulfilled, onrejected);

    return builder;
}

function setupMockDb(config: {
    tables?: Record<string, Array<QueryResult | Error>>;
    rpc?: Record<string, Array<QueryResult | Error>>;
} = {}): MockDb {
    const tableQueues = new Map<string, Array<QueryResult | Error>>(
        Object.entries(config.tables ?? {}).map(([k, v]) => [k, [...v]]),
    );
    const rpcQueues = new Map<string, Array<QueryResult | Error>>(
        Object.entries(config.rpc ?? {}).map(([k, v]) => [k, [...v]]),
    );
    const queries: RecordedQuery[] = [];
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];

    const from = vi.fn((table: string) => {
        const queue = tableQueues.get(table);
        if (!queue || queue.length === 0) {
            throw new Error(`Unexpected table query: ${table}`);
        }
        const nextResult = queue.shift() as QueryResult | Error;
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
        const nextResult = queue.shift() as QueryResult | Error;
        return nextResult instanceof Error ? Promise.reject(nextResult) : Promise.resolve(nextResult);
    });

    const client: MockDb = { from, rpc, queries, rpcCalls };
    mocked.createAdminClient.mockReturnValue(client);
    return client;
}

function hasEqCall(query: RecordedQuery, column: string, value: unknown): boolean {
    return query.calls.some((c) => c.method === 'eq' && c.args[0] === column && c.args[1] === value);
}

describe('Extracted backend services coverage', () => {
    let errorSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        vi.resetAllMocks();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mocked.requireSessionContext.mockResolvedValue({ userId: USER, organizationId: ORG });
        mocked.requirePermission.mockResolvedValue({ userId: USER, organizationId: ORG });
        mocked.requireAuditedAdminAction.mockResolvedValue({ userId: USER, organizationId: ORG });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('GoalsCommissionsService', () => {
        it('returns org users with goals for admin and restricts vendedor to self', async () => {
            const dbAdmin = setupMockDb({
                tables: {
                    profiles: [
                        { data: { role: 'admin', status: 'active', organization_id: ORG }, error: null },
                        {
                            data: [
                                {
                                    id: USER,
                                    organization_id: ORG,
                                    full_name: 'Carlos',
                                    email: 'carlos@org.test',
                                    role: 'admin',
                                    avatar_url: null,
                                    monthly_goal: 50000,
                                    yearly_goal: 600000,
                                    quarterly_goals: null,
                                    commission_rules: null,
                                    status: 'active',
                                },
                            ],
                            count: 1,
                            error: null,
                        },
                    ],
                },
            });

            const users = await GoalsCommissionsService.getUsersWithGoals();
            expect(users).toHaveLength(1);
            expect(users[0].avatar).toBe('C');
            expect(hasEqCall(dbAdmin.queries[1], 'organization_id', ORG)).toBe(true);
            expect(hasEqCall(dbAdmin.queries[1], 'id', USER)).toBe(false);

            const dbVendor = setupMockDb({
                tables: {
                    profiles: [
                        { data: { role: 'vendedor', status: 'active', organization_id: ORG }, error: null },
                        {
                            data: [
                                {
                                    id: OTHER_USER,
                                    organization_id: ORG,
                                    full_name: 'Leaked',
                                    email: 'x@org.test',
                                    role: 'vendedor',
                                    avatar_url: null,
                                    monthly_goal: 100,
                                    yearly_goal: 1200,
                                    quarterly_goals: null,
                                    commission_rules: null,
                                    status: 'active',
                                },
                            ],
                            count: 1,
                            error: null,
                        },
                    ],
                },
            });
            await expect(GoalsCommissionsService.getUsersWithGoals()).rejects.toThrow('Metas indisponíveis.');
            expect(hasEqCall(dbVendor.queries[1], 'id', USER)).toBe(true);
        });

        it('validates and updates user goals and manages campaigns CRUD', async () => {
            const badGoal = await GoalsCommissionsService.updateUserGoals(USER, {
                monthly_goal: -10,
            } as Partial<UserGoalData>);
            expect(badGoal).toEqual({ success: false, error: 'Campos de metas ou comissões inválidos.' });

            const db = setupMockDb({
                tables: {
                    profiles: [{ data: { id: USER }, error: null }],
                    campaigns: [
                        { data: [{ id: CAMPAIGN_ID, name: 'Q4 Boost', start_date: '2026-10-01', end_date: '2026-12-31' }], error: null },
                        { data: null, error: null },
                        { data: { id: CAMPAIGN_ID }, error: null },
                        { data: { id: CAMPAIGN_ID }, error: null },
                    ],
                },
            });

            expect(await GoalsCommissionsService.updateUserGoals(USER, { monthly_goal: 20000 })).toEqual({ success: true });
            expect(mocked.requirePermission).toHaveBeenCalledWith('goals:manage');

            const campaigns = await GoalsCommissionsService.getCampaigns();
            expect(campaigns).toHaveLength(1);
            expect(campaigns[0].name).toBe('Q4 Boost');

            const invalidCampaign = await GoalsCommissionsService.createCampaign({ name: 'Bad', commission_percent: 150 });
            expect(invalidCampaign).toEqual({ success: false, error: 'Campos da campanha inválidos.' });

            expect(
                await GoalsCommissionsService.createCampaign({
                    name: 'Q4 Boost',
                    active: true,
                    commission_percent: 5,
                }),
            ).toEqual({ success: true });
            expect(await GoalsCommissionsService.updateCampaign(CAMPAIGN_ID, { active: false })).toEqual({ success: true });
            expect(await GoalsCommissionsService.deleteCampaign(CAMPAIGN_ID)).toEqual({ success: true });
            expect(hasEqCall(db.queries[4], 'organization_id', ORG)).toBe(true);
        });

        it('enforces self-ownership on scenarios CRUD and applies scenarios atomically', async () => {
            await expect(GoalsCommissionsService.getScenarios(OTHER_USER)).rejects.toThrow('Acesso negado ao cenário.');

            const db = setupMockDb({
                tables: {
                    scenarios: [
                        { data: [{ id: SCENARIO_ID, name: 'Base 2027' }], error: null },
                        { data: { id: SCENARIO_ID }, error: null },
                    ],
                },
                rpc: {
                    crm_save_personal_scenario: [{ data: { id: SCENARIO_ID }, error: null }],
                    crm_apply_goals_atomic: [{ data: { success: true, updated: 3 }, error: null }],
                },
            });

            const scenarios = await GoalsCommissionsService.getScenarios(USER);
            expect(scenarios).toHaveLength(1);

            expect(await GoalsCommissionsService.saveScenario({ name: '   ' })).toEqual({
                success: false,
                error: 'Cenário inválido.',
            });
            expect(await GoalsCommissionsService.saveScenario({ name: 'Base 2027', revenue_goal: 1000000 })).toEqual({
                success: true,
            });
            expect(db.rpcCalls[0].fn).toBe('crm_save_personal_scenario');

            expect(await GoalsCommissionsService.deleteScenario(SCENARIO_ID)).toEqual({ success: true });
            expect(await GoalsCommissionsService.applyScenarioToGoals(SCENARIO_ID)).toEqual({ success: true });
            expect(db.rpcCalls[1].params.p_scenario).toBe(SCENARIO_ID);
        });

        it('calculates and commits commission status transitions and rejects stale snapshots', async () => {
            expect(
                await GoalsCommissionsService.updateDealCommissionStatus(DEAL_ID, {
                    commission_status: 'paid',
                    expected_status: 'pending',
                    extra_field: true,
                }),
            ).toEqual({ success: false, error: 'Alteração de comissão inválida.' });

            const db = setupMockDb({
                rpc: {
                    crm_commission_snapshot: [
                        { data: { status: 'paid', token: 'tok-stale', deal: {} }, error: null },
                        {
                            data: {
                                status: 'pending',
                                token: 'tok-valid',
                                rules: {
                                    hardware: { base: 10, new: 12 },
                                    software: { base: 8, new: 10 },
                                    services: { base: 5, new: 7 },
                                },
                                deal: {
                                    commission_deduction: 20,
                                    is_new_client: false,
                                    deal_products: [
                                        {
                                            organization_id: ORG,
                                            category: 'Hardware',
                                            quantity: 2,
                                            unit_price: 1000,
                                            cost: 500,
                                            pricing_model: 'one_time',
                                        },
                                    ],
                                },
                            },
                            error: null,
                        },
                    ],
                    crm_commit_commission: [{ data: { success: true, status: 'paid' }, error: null }],
                },
            });

            const stale = await GoalsCommissionsService.updateDealCommissionStatus(DEAL_ID, {
                commission_status: 'paid',
                expected_status: 'pending',
            });
            expect(stale.success).toBe(false);

            const paid = await GoalsCommissionsService.updateDealCommissionStatus(DEAL_ID, {
                commission_status: 'paid',
                expected_status: 'pending',
            });
            expect(paid).toEqual({ success: true });
            // grossMargin = (1000 - 500) * 2 = 1000; netMargin = 1000 * 0.8 = 800; rate = 10% => 80
            expect(db.rpcCalls[2].params.p_value).toBeCloseTo(80, 5);
            expect(db.rpcCalls[2].params.p_token).toBe('tok-valid');
        });
    });

    describe('PriceListService', () => {
        it('lists price list batches and verifies exact batch item counts', async () => {
            setupMockDb({
                tables: {
                    crm_price_list_batches: [
                        {
                            data: [
                                {
                                    id: BATCH_ID,
                                    name: 'Tabela Q4',
                                    manufacturer: 'Cisco',
                                    file_name: 'cisco.csv',
                                    currency: 'USD',
                                    uploaded_at: '2026-11-15T10:00:00Z',
                                    total_products: 1,
                                    created_products: 0,
                                },
                            ],
                            count: 1,
                            error: null,
                        },
                        { data: { id: BATCH_ID, total_products: 1 }, error: null },
                    ],
                    crm_price_list_items: [
                        {
                            data: [
                                {
                                    sku: 'SW-100',
                                    name: 'Switch',
                                    category: 'Hardware',
                                    amount: '450.00',
                                    product_id: PRODUCT_ID,
                                    disposition: 'existing',
                                },
                            ],
                            count: 1,
                            error: null,
                        },
                    ],
                },
            });

            const lists = await PriceListService.getPriceLists();
            expect(lists).toEqual({
                success: true,
                total: 1,
                data: expect.arrayContaining([expect.objectContaining({ id: BATCH_ID })]),
            });

            const items = await PriceListService.getPriceListItems(BATCH_ID);
            expect(items).toEqual({
                success: true,
                data: [expect.objectContaining({ sku: 'SW-100', amount: '450.00' })],
            });

            const badId = await PriceListService.getPriceListItems('invalid-id');
            expect(badId).toEqual({ success: false, error: 'Não foi possível consultar as tabelas de preço.' });
        });

        it('assembles supplier cost references for a tenant-owned product', async () => {
            setupMockDb({
                tables: {
                    products: [{ data: { id: PRODUCT_ID, organization_id: ORG }, error: null }],
                    crm_price_list_batches: [
                        {
                            data: [
                                {
                                    id: BATCH_ID,
                                    organization_id: ORG,
                                    name: 'Lista Nov',
                                    manufacturer: 'Cisco',
                                    currency: 'USD',
                                    uploaded_at: '2026-11-20T12:00:00Z',
                                },
                            ],
                            count: 1,
                            error: null,
                        },
                    ],
                    crm_price_list_items: [
                        {
                            data: [
                                {
                                    batch_id: BATCH_ID,
                                    organization_id: ORG,
                                    product_id: PRODUCT_ID,
                                    amount: '320.50',
                                },
                            ],
                            count: 1,
                            error: null,
                        },
                    ],
                },
            });

            const refs = await PriceListService.getSupplierCostReferences(PRODUCT_ID);
            expect(refs).toEqual({
                success: true,
                matched: 1,
                scanned: 1,
                total: 1,
                data: [
                    {
                        batchId: BATCH_ID,
                        listName: 'Lista Nov',
                        manufacturer: 'Cisco',
                        currency: 'USD',
                        amount: '320.50',
                        uploadedAt: '2026-11-20T12:00:00Z',
                    },
                ],
            });
        });

        it('previews, confirms, and fails closed on deletePriceListAction', async () => {
            const validInput = {
                name: 'Import Nov',
                manufacturer: 'Cisco',
                fileName: 'nov.csv',
                currency: 'USD',
                allowNew: true,
                rows: [{ sku: 'SW-1', name: 'Switch', category: 'Hardware', amount: '125.00' }],
            };

            setupMockDb({
                rpc: {
                    crm_preview_price_list: [
                        {
                            data: [
                                {
                                    sku: 'SW-1',
                                    name: 'Switch',
                                    category: 'Hardware',
                                    amount: '125.00',
                                    product_id: null,
                                    catalog_name: null,
                                    disposition: 'create',
                                },
                            ],
                            error: null,
                        },
                    ],
                    crm_import_price_list: [
                        { data: { success: true, id: BATCH_ID, total: 1, created: 1 }, error: null },
                    ],
                },
            });

            const preview = await PriceListService.previewPriceListAction(validInput);
            expect(preview.success).toBe(true);
            expect(mocked.requirePermission).toHaveBeenCalledWith('products:create');

            const confirmed = await PriceListService.confirmPriceListAction(
                validInput,
                preview.success ? preview.data : [],
                REQUEST_ID,
            );
            expect(confirmed).toEqual({ success: true, id: BATCH_ID, total: 1, created: 1 });

            const deletedAllowed = await PriceListService.deletePriceListAction(BATCH_ID);
            expect(deletedAllowed).toEqual({
                success: false,
                error: 'O histórico de importações é preservado e não pode ser excluído.',
            });

            mocked.requirePermission.mockRejectedValueOnce(new Error('Forbidden'));
            const deletedDenied = await PriceListService.deletePriceListAction(BATCH_ID);
            expect(deletedDenied).toEqual({ success: false, error: 'Operação não permitida.' });
        });
    });

    describe('IntegrationService', () => {
        it('lists integrations, API keys, and webhooks behind integrations:manage permission', async () => {
            setupMockDb({
                tables: {
                    integrations: [
                        {
                            data: [
                                {
                                    id: INTEGRATION_ID,
                                    organization_id: ORG,
                                    name: 'Microsoft 365',
                                    provider: 'azure',
                                    status: 'connected',
                                    last_sync: '2026-12-01T10:00:00Z',
                                    created_at: '2026-11-01T10:00:00Z',
                                },
                            ],
                            error: null,
                        },
                    ],
                    api_keys: [
                        {
                            data: [
                                {
                                    id: API_KEY_ID,
                                    organization_id: ORG,
                                    name: 'Legacy ERP',
                                    status: 'active',
                                    created_at: '2026-11-01T10:00:00Z',
                                },
                            ],
                            error: null,
                        },
                    ],
                    webhooks: [
                        {
                            data: [
                                {
                                    id: WEBHOOK_ID,
                                    organization_id: ORG,
                                    url: 'https://hooks.partner.example/crm',
                                    events: ['deal.created'],
                                    status: 'inactive',
                                    created_at: '2026-11-01T10:00:00Z',
                                    last_triggered: null,
                                    configuration_version: 1,
                                },
                            ],
                            error: null,
                        },
                    ],
                },
            });

            const integrations = await IntegrationService.getIntegrations();
            expect(integrations[0]).toMatchObject({ id: INTEGRATION_ID, status: 'connected' });

            const apiKeys = await IntegrationService.getApiKeys();
            expect(apiKeys[0]).toMatchObject({ id: API_KEY_ID, name: 'Legacy ERP' });

            const webhooks = await IntegrationService.getWebhooks();
            expect(webhooks[0]).toMatchObject({
                id: WEBHOOK_ID,
                destination: 'https://hooks.partner.example',
                draft: true,
                canDelete: true,
            });
            expect(mocked.requirePermission).toHaveBeenCalledWith('integrations:manage');

            mocked.requirePermission.mockRejectedValueOnce(new Error('Forbidden'));
            await expect(IntegrationService.getIntegrations()).rejects.toThrow('Forbidden');
        });

        it('enforces audited admin mutations, webhook HTTPS validation, and fail-closed API key rules', async () => {
            await expect(
                IntegrationService.toggleIntegrationStatus(INTEGRATION_ID, 'disconnected'),
            ).rejects.toThrow('Conexão externa ainda não suportada neste cadastro.');

            await expect(IntegrationService.createApiKey('Nova Chave')).rejects.toThrow('Emissão indisponível');
            await expect(IntegrationService.deleteApiKey(API_KEY_ID)).rejects.toThrow('Registro legado preservado');
            await expect(
                IntegrationService.createWebhook({
                    url: 'https://hooks.partner.example/crm',
                    events: ['deal.created'],
                    status: 'active',
                }),
            ).rejects.toThrow('O webhook deve ser registrado pausado.');
            await expect(
                IntegrationService.createWebhook({
                    url: 'http://localhost:8080/hook',
                    events: ['deal.created'],
                    status: 'inactive',
                }),
            ).rejects.toThrow('Use um endereço HTTPS público');

            const db = setupMockDb({
                rpc: {
                    crm_manage_integration_registration: [
                        { data: { success: true, kind: 'integration', status: 'disconnected', id: INTEGRATION_ID }, error: null },
                        { data: { success: true, kind: 'api_key', status: 'revoked', id: API_KEY_ID }, error: null },
                        { data: { success: true, kind: 'webhook', status: 'inactive', id: WEBHOOK_ID }, error: null },
                        { data: { success: true, kind: 'webhook', status: 'inactive', id: WEBHOOK_ID }, error: null },
                        { data: { success: true, kind: 'webhook', status: 'deleted', id: WEBHOOK_ID }, error: null },
                    ],
                },
            });

            expect(await IntegrationService.toggleIntegrationStatus(INTEGRATION_ID, 'connected')).toEqual({
                success: true,
                id: INTEGRATION_ID,
                status: 'disconnected',
            });
            expect(await IntegrationService.revokeApiKey(API_KEY_ID)).toEqual({
                success: true,
                id: API_KEY_ID,
                status: 'revoked',
            });
            expect(
                await IntegrationService.createWebhook({
                    url: 'https://hooks.partner.example/crm',
                    events: ['deal.updated', 'deal.created'],
                    status: 'inactive',
                }),
            ).toEqual({ success: true, id: WEBHOOK_ID, status: 'inactive' });
            expect(db.rpcCalls[2].params.p_fields).toEqual({
                url: 'https://hooks.partner.example/crm',
                events: ['deal.created', 'deal.updated'],
            });
            expect(await IntegrationService.pauseWebhook(WEBHOOK_ID)).toEqual({
                success: true,
                id: WEBHOOK_ID,
                status: 'inactive',
            });
            expect(await IntegrationService.deleteWebhook(WEBHOOK_ID)).toEqual({
                success: true,
                id: WEBHOOK_ID,
                status: 'deleted',
            });
        });
    });

    describe('GamificationService', () => {
        it('returns ranked leaderboard enriched with profiles and normalized badges', async () => {
            const db = setupMockDb({
                tables: {
                    user_scores: [
                        {
                            data: [
                                {
                                    user_id: USER,
                                    total_score: 1200,
                                    deals_won_count: 8,
                                    revenue_generated: 300000,
                                    current_streak: 4,
                                },
                                {
                                    user_id: OTHER_USER,
                                    total_score: 750,
                                    deals_won_count: 5,
                                    revenue_generated: 150000,
                                    current_streak: 2,
                                },
                            ],
                            error: null,
                        },
                    ],
                    profiles: [
                        {
                            data: [{ id: USER, full_name: 'Top Seller', email: 'top@org.test' }],
                            error: null,
                        },
                    ],
                    user_badges: [
                        {
                            data: [
                                {
                                    user_id: USER,
                                    badge_id: 'b-1',
                                    gamification_badges: { name: 'Closer', description: '5+ deals', icon: 'trophy' },
                                },
                                {
                                    user_id: OTHER_USER,
                                    badge_id: 'b-2',
                                    gamification_badges: [{ name: 'Starter', description: 'First deal', icon: 'star' }],
                                },
                            ],
                            error: null,
                        },
                    ],
                },
            });

            const leaderboard = await getLeaderboard();
            expect(leaderboard).toHaveLength(2);
            expect(leaderboard[0].user).toEqual({ name: 'Top Seller', email: 'top@org.test' });
            expect(leaderboard[0].total_score).toBe(1200);
            expect(leaderboard[0].badges).toEqual([
                { id: 'b-1', name: 'Closer', description: '5+ deals', icon: 'trophy' },
            ]);
            expect(leaderboard[1].user).toEqual({ name: 'Usuário Desconhecido', email: '' });
            expect(leaderboard[1].badges).toEqual([
                { id: 'b-2', name: 'Starter', description: 'First deal', icon: 'star' },
            ]);
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);
        });

        it('returns empty array on query failure without throwing', async () => {
            setupMockDb({
                tables: {
                    user_scores: [{ data: null, error: { message: 'db unavailable' } }],
                },
            });
            expect(await getLeaderboard()).toEqual([]);
        });
    });

    describe('AuditService', () => {
        it('lists org-scoped audit logs behind audit:view permission and rejects client-supplied createAuditLog', async () => {
            const db = setupMockDb({
                tables: {
                    audit_logs: [
                        {
                            data: [
                                {
                                    id: 'log-1',
                                    user_name: 'admin@org.test',
                                    action: 'users.invite',
                                    details: 'Invited member',
                                    category: 'security',
                                    created_at: '2026-12-01T10:00:00Z',
                                    ip_address: null,
                                },
                            ],
                            error: null,
                        },
                    ],
                },
            });

            const logs = await getAuditLogs();
            expect(mocked.requirePermission).toHaveBeenCalledWith('audit:view');
            expect(hasEqCall(db.queries[0], 'organization_id', ORG)).toBe(true);
            expect(logs).toEqual([
                {
                    id: 'log-1',
                    user: 'admin@org.test',
                    action: 'users.invite',
                    details: 'Invited member',
                    category: 'security',
                    timestamp: '2026-12-01T10:00:00Z',
                    ip: '0.0.0.0',
                },
            ]);

            mocked.createAdminClient.mockClear();
            const forged = await createAuditLog({
                user: 'attacker',
                action: 'fake.event',
                details: 'spoofed',
                category: 'security',
                ip: '1.2.3.4',
            });
            expect(forged).toEqual({ success: false, error: 'Forbidden: audit trail is server controlled' });
            expect(mocked.createAdminClient).not.toHaveBeenCalled();
        });
    });

    describe('DealRoomService & PublicDealRoomService', () => {
        it('gets or creates a deal room and never leaks raw DB error messages', async () => {
            setupMockDb({
                tables: {
                    deal_rooms: [
                        { data: { id: 'room-1', deal_id: DEAL_ID, organization_id: ORG }, error: null },
                        { data: null, error: null },
                        { data: { id: 'room-new', deal_id: DEAL_ID, organization_id: ORG }, error: null },
                        { data: null, error: { code: '42P01', message: 'FATAL: relation deal_rooms host=10.9.9.9' } },
                        { data: null, error: null },
                        { data: null, error: { code: '23505', message: 'duplicate key constraint secret_idx_99' } },
                    ],
                },
            });

            const existing = await getOrCreateDealRoom(DEAL_ID);
            expect(existing).toEqual({ success: true, data: { id: 'room-1', deal_id: DEAL_ID, organization_id: ORG } });

            const created = await getOrCreateDealRoom(DEAL_ID);
            expect(created).toEqual({ success: true, data: { id: 'room-new', deal_id: DEAL_ID, organization_id: ORG } });

            const readErr = await getOrCreateDealRoom(DEAL_ID);
            expect(readErr).toEqual({ success: false, error: 'Não foi possível consultar a sala da oportunidade.' });
            expect(readErr.error).not.toContain('10.9.9.9');
            expect(readErr.error).not.toContain('FATAL');

            const createErr = await getOrCreateDealRoom(DEAL_ID);
            expect(createErr).toEqual({ success: false, error: 'Não foi possível criar a sala da oportunidade.' });
            expect(createErr.error).not.toContain('secret_idx_99');
        });

        it('fetches public room data by token and sanitizes both RPC errors and thrown exceptions', async () => {
            setupMockDb({
                rpc: {
                    get_deal_room_by_token: [
                        { data: { title: 'Sala Pública', items: [] }, error: null },
                        { data: null, error: { code: 'P0001', message: 'DETAIL: pg_secret_token_mismatch internal' } },
                        new Error('ECONNREFUSED postgres://internal-secret:5432'),
                    ],
                },
            });

            const ok = await fetchPublicRoomData('pub-token-1');
            expect(ok).toEqual({ success: true, data: { title: 'Sala Pública', items: [] } });

            const rpcErr = await fetchPublicRoomData('pub-token-2');
            expect(rpcErr).toEqual({ success: false, error: 'Não foi possível recuperar os dados da sala.' });
            expect(rpcErr.error).not.toContain('pg_secret_token_mismatch');

            const thrownErr = await fetchPublicRoomData('pub-token-3');
            expect(thrownErr).toEqual({ success: false, error: 'Erro interno ao recuperar dados da sala.' });
            expect(thrownErr.error).not.toContain('internal-secret');
        });
    });

    describe('ThemeService', () => {
        it('confirms theme persistence via update readback and rejects mismatches or missing rows with bounded diagnostics', async () => {
            const db = setupMockDb({
                tables: {
                    profiles: [
                        { data: { id: USER, theme_preference: 'dark' }, error: null },
                        { data: { id: USER, theme_preference: 'light' }, error: null },
                        { data: null, error: null },
                        { data: null, error: { code: '42501', message: 'permission denied' } },
                        { data: null, error: { code: 'SELECT * FROM secret; --', message: 'unsafe' } },
                        new Error('socket hangup'),
                    ],
                },
            });

            expect(await ThemeService.updateUserTheme('dark')).toEqual({ success: true });
            expect(hasEqCall(db.queries[0], 'id', USER)).toBe(true);

            errorSpy.mockClear();
            await expect(ThemeService.updateUserTheme('dark')).rejects.toThrow('Failed to persist theme preference');
            expect(errorSpy).toHaveBeenCalledWith('CRM_THEME_WRITE_DIAGNOSTIC=WRITE_MISMATCH');

            errorSpy.mockClear();
            await expect(ThemeService.updateUserTheme('dark')).rejects.toThrow('Failed to persist theme preference');
            expect(errorSpy).toHaveBeenCalledWith('CRM_THEME_WRITE_DIAGNOSTIC=NO_ROW');

            errorSpy.mockClear();
            await expect(ThemeService.updateUserTheme('dark')).rejects.toThrow('Failed to persist theme preference');
            expect(errorSpy).toHaveBeenCalledWith('CRM_THEME_WRITE_DIAGNOSTIC=42501');

            errorSpy.mockClear();
            await expect(ThemeService.updateUserTheme('dark')).rejects.toThrow('Failed to persist theme preference');
            expect(errorSpy).toHaveBeenCalledWith('CRM_THEME_WRITE_DIAGNOSTIC=NO_ROW');

            errorSpy.mockClear();
            await expect(ThemeService.updateUserTheme('dark')).rejects.toThrow('Failed to contact theme preference storage');
            expect(errorSpy).toHaveBeenCalledWith('CRM_THEME_WRITE_DIAGNOSTIC=TRANSPORT');
        });

        it('emits bounded AUTH and CLIENT diagnostics and resolves user/org theme reads safely', async () => {
            mocked.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            await expect(ThemeService.updateUserTheme('light')).rejects.toThrow('Failed to authorize theme preference');
            expect(errorSpy).toHaveBeenCalledWith('CRM_THEME_WRITE_DIAGNOSTIC=AUTH');

            errorSpy.mockClear();
            mocked.createAdminClient.mockImplementationOnce(() => {
                throw new Error('missing key');
            });
            await expect(ThemeService.updateUserTheme('light')).rejects.toThrow(
                'Failed to initialize theme preference storage',
            );
            expect(errorSpy).toHaveBeenCalledWith('CRM_THEME_WRITE_DIAGNOSTIC=CLIENT');

            setupMockDb({
                tables: {
                    profiles: [{ data: { theme_preference: 'dark' }, error: null }],
                    app_settings: [
                        { data: { value: { name: 'Infodive', primary_color: '#0055aa', secondary_color: '#11aa88' } }, error: null },
                        { data: { value: { name: 'Infodive', primary_color: '#0055aa', secondary_color: '#11aa88' } }, error: null },
                    ],
                },
            });

            expect(await ThemeService.getUserTheme()).toBe('dark');
            expect(await ThemeService.getOrganizationTheme()).toEqual({
                theme_primary: '#0055aa',
                theme_accent: '#11aa88',
            });

            mocked.requireSessionContext.mockRejectedValueOnce(new Error('Unauthorized'));
            expect(await ThemeService.getUserTheme()).toBe('light');
        });
    });
});
