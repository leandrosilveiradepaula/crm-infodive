import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import commissionFixture from '../../test/fixtures/characterization/commission/commission-calculation.cases.json';
import goalsDistributionFixture from '../../test/fixtures/characterization/commission/goals-distribution.cases.json';

const mocked = vi.hoisted(() => ({
    createAdminClient: vi.fn(),
    requireSessionContext: vi.fn(),
    requirePermission: vi.fn(),
}));

vi.mock('../src/lib/supabase/admin', () => ({
    createAdminClient: mocked.createAdminClient,
}));
vi.mock('../src/lib/auth-server', () => ({
    requireSessionContext: mocked.requireSessionContext,
}));
vi.mock('../src/lib/server-authorization', () => ({
    requirePermission: mocked.requirePermission,
}));

import { calculateDealCommission, frozenCommissionValue } from '../src/contracts/commissionCalculator';
import { validateDistributionWeights } from '../src/contracts/goal-mutation-validation';
import {
    applyScenarioToGoals,
    updateDealCommissionStatus,
} from '../src/services/GoalsCommissionsService';
import type { Deal, DealProduct } from '../src/contracts/deal';
import type { Profile } from '../src/contracts/profile';

const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const DEAL_ID = '33333333-3333-4333-8333-333333333333';
const SCENARIO_ID = '44444444-4444-4444-8444-444444444444';

interface RpcResponse {
    data: unknown;
    error: { code?: string; message?: string } | null;
}

interface RpcCall {
    fn: string;
    params: Record<string, unknown>;
}

function setupRpcMock(queues: Record<string, RpcResponse[]>) {
    const rpcCalls: RpcCall[] = [];
    const remaining: Record<string, RpcResponse[]> = Object.fromEntries(
        Object.entries(queues).map(([fn, items]) => [fn, [...items]]),
    );

    const rpc = vi.fn(async (fn: string, params: Record<string, unknown> = {}) => {
        rpcCalls.push({ fn, params });
        const next = remaining[fn]?.shift();
        if (!next) {
            throw new Error(`Unexpected RPC call: ${fn}`);
        }
        return next;
    });

    mocked.createAdminClient.mockReturnValue({ rpc });
    return { rpc, rpcCalls };
}

function toSyntheticDealProducts(
    items: Array<Record<string, unknown>>,
    orgId = ORG_ID,
): DealProduct[] {
    return items.map((item, idx) => ({
        id: `55555555-5555-4555-8555-00000000000${idx + 1}`,
        organization_id: (item.organization_id as string | undefined) ?? orgId,
        deal_id: DEAL_ID,
        name: `Item Sintético ${idx + 1}`,
        margin: 0,
        quantity: Number(item.quantity ?? 0),
        unit_price: Number(item.unit_price ?? 0),
        cost: Number(item.cost ?? 0),
        category: item.category as string | undefined,
        pricing_model: item.pricing_model as DealProduct['pricing_model'],
        is_optional: item.is_optional as boolean | undefined,
    }));
}

describe('Story 1.3 characterization — Commission calculation (back)', () => {
    describe('calculateDealCommission (frozen cases)', () => {
        it.each(commissionFixture.calculateDealCommissionCases)(
            'case: $name',
            (testCase) => {
                const ownerRules: Profile['commission_rules'] | string | null =
                    'useDefaultRules' in testCase && testCase.useDefaultRules
                        ? commissionFixture.defaultRules
                        : ('ownerRules' in testCase
                              ? (testCase.ownerRules as Profile['commission_rules'] | string | null)
                              : null);

                const deal: Partial<Deal> = {
                    is_new_client: testCase.deal.is_new_client,
                    commission_deduction:
                        'commission_deduction' in testCase.deal
                            ? (testCase.deal.commission_deduction as number)
                            : undefined,
                    deal_products: toSyntheticDealProducts(
                        testCase.deal.deal_products as Array<Record<string, unknown>>,
                    ),
                };

                const result = calculateDealCommission(deal, ownerRules, testCase.legacyRate);

                expect(result.netMargin).toBeCloseTo(testCase.expected.netMargin, 8);
                expect(result.commission).toBeCloseTo(testCase.expected.commission, 8);
                expect(result.appliedRate).toBe(testCase.expected.appliedRate);
                expect(result.debug).toEqual(testCase.expected.debug);
            },
        );

        it('handles omitted deal_products with zero commission and default 21% deduction', () => {
            const result = calculateDealCommission({}, null, 0);
            expect(result).toEqual({
                commission: 0,
                netMargin: 0,
                appliedRate: 0,
                debug: {
                    deduction: 0.21,
                    productsCount: 0,
                    hasRules: false,
                },
            });
        });
    });

    describe('frozenCommissionValue (frozen cases)', () => {
        it.each(commissionFixture.frozenCommissionValueCases)(
            'case: $name',
            ({ input, expected }) => {
                expect(frozenCommissionValue(input)).toBe(expected);
            },
        );

        it('returns null for undefined, NaN, Infinity, -Infinity and objects', () => {
            expect(frozenCommissionValue(undefined)).toBeNull();
            expect(frozenCommissionValue(Number.NaN)).toBeNull();
            expect(frozenCommissionValue(Number.POSITIVE_INFINITY)).toBeNull();
            expect(frozenCommissionValue(Number.NEGATIVE_INFINITY)).toBeNull();
            expect(frozenCommissionValue({})).toBeNull();
        });
    });

    describe('GoalsCommissionsService.updateDealCommissionStatus (snapshot & commit)', () => {
        beforeEach(() => {
            vi.clearAllMocks();
            mocked.requirePermission.mockResolvedValue({
                userId: ACTOR_ID,
                organizationId: ORG_ID,
            });
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it.each(commissionFixture.serviceSnapshotCommitCases)(
            'snapshot -> commit case: $name',
            async (testCase) => {
                const snapshotDealProducts = toSyntheticDealProducts(
                    testCase.snapshot.deal.deal_products as Array<Record<string, unknown>>,
                );

                const { rpcCalls } = setupRpcMock({
                    crm_commission_snapshot: [
                        {
                            data: {
                                ...testCase.snapshot,
                                deal: {
                                    ...testCase.snapshot.deal,
                                    deal_products: snapshotDealProducts,
                                },
                            },
                            error: null,
                        },
                    ],
                    crm_commit_commission: [
                        {
                            data: {
                                success: true,
                                status: testCase.expectedCommit.p_target,
                                value: testCase.expectedCommit.p_value,
                            },
                            error: null,
                        },
                    ],
                });

                const result = await updateDealCommissionStatus(DEAL_ID, testCase.updates);

                expect(result).toEqual({ success: true });
                expect(rpcCalls).toHaveLength(2);
                expect(rpcCalls[0]).toEqual({
                    fn: 'crm_commission_snapshot',
                    params: {
                        p_org: ORG_ID,
                        p_actor: ACTOR_ID,
                        p_deal: DEAL_ID,
                    },
                });
                expect(rpcCalls[1].fn).toBe('crm_commit_commission');
                expect(rpcCalls[1].params.p_org).toBe(ORG_ID);
                expect(rpcCalls[1].params.p_actor).toBe(ACTOR_ID);
                expect(rpcCalls[1].params.p_deal).toBe(DEAL_ID);
                expect(rpcCalls[1].params.p_token).toBe(testCase.expectedCommit.p_token);
                expect(rpcCalls[1].params.p_target).toBe(testCase.expectedCommit.p_target);

                if (testCase.expectedCommit.p_value === null) {
                    expect(rpcCalls[1].params.p_value).toBeNull();
                } else {
                    expect(rpcCalls[1].params.p_value).toBeCloseTo(
                        testCase.expectedCommit.p_value,
                        8,
                    );
                }
            },
        );

        it('rejects paid replay when historical frozen value is missing (null)', async () => {
            const { rpcCalls } = setupRpcMock({
                crm_commission_snapshot: [
                    {
                        data: {
                            status: 'paid',
                            token: 'tok-missing-value',
                            value: null,
                            rules: null,
                            deal: { deal_products: [] },
                        },
                        error: null,
                    },
                ],
            });

            const result = await updateDealCommissionStatus(DEAL_ID, {
                commission_status: 'paid',
                expected_status: 'paid',
            });

            expect(result).toEqual({
                success: false,
                error: 'Comissão paga sem valor confirmado. Revise o histórico.',
            });
            expect(rpcCalls).toHaveLength(1);
        });

        it('rejects stale snapshot status mismatch before commit', async () => {
            const { rpcCalls } = setupRpcMock({
                crm_commission_snapshot: [
                    {
                        data: {
                            status: 'paid',
                            token: 'tok-stale',
                            value: 100,
                            deal: { deal_products: [] },
                        },
                        error: null,
                    },
                ],
            });

            const result = await updateDealCommissionStatus(DEAL_ID, {
                commission_status: 'paid',
                expected_status: 'pending',
            });

            expect(result).toEqual({
                success: false,
                error: 'Comissão alterada ou indisponível. Recarregue e revise.',
            });
            expect(rpcCalls).toHaveLength(1);
        });

        it('rejects malformed updates before calling snapshot RPC', async () => {
            const { rpcCalls } = setupRpcMock({});

            expect(
                await updateDealCommissionStatus(DEAL_ID, {
                    commission_status: 'paid',
                    expected_status: 'pending',
                    commission_value_final: 9999,
                }),
            ).toEqual({ success: false, error: 'Alteração de comissão inválida.' });

            expect(
                await updateDealCommissionStatus(DEAL_ID, {
                    commission_status: 'cancelled',
                    expected_status: 'pending',
                }),
            ).toEqual({ success: false, error: 'Alteração de comissão inválida.' });

            expect(rpcCalls).toHaveLength(0);
        });

        it.each([
            {
                name: 'empty deal_products',
                deal: { deal_products: [] },
            },
            {
                name: 'foreign organization_id on product',
                deal: {
                    deal_products: [
                        {
                            organization_id: '99999999-9999-4999-8999-999999999999',
                            quantity: 1,
                            unit_price: 1000,
                            cost: 500,
                        },
                    ],
                },
            },
            {
                name: 'zero quantity',
                deal: {
                    deal_products: [
                        {
                            organization_id: ORG_ID,
                            quantity: 0,
                            unit_price: 1000,
                            cost: 500,
                        },
                    ],
                },
            },
            {
                name: 'negative cost',
                deal: {
                    deal_products: [
                        {
                            organization_id: ORG_ID,
                            quantity: 1,
                            unit_price: 1000,
                            cost: -1,
                        },
                    ],
                },
            },
            {
                name: 'commission_deduction above 100',
                deal: {
                    commission_deduction: 101,
                    deal_products: [
                        {
                            organization_id: ORG_ID,
                            quantity: 1,
                            unit_price: 1000,
                            cost: 500,
                        },
                    ],
                },
            },
        ])('rejects pending->paid commit with invalid snapshot data: $name', async ({ deal }) => {
            const { rpcCalls } = setupRpcMock({
                crm_commission_snapshot: [
                    {
                        data: {
                            status: 'pending',
                            token: 'tok-invalid-data',
                            rules: commissionFixture.defaultRules,
                            deal,
                        },
                        error: null,
                    },
                ],
            });

            const result = await updateDealCommissionStatus(DEAL_ID, {
                commission_status: 'paid',
                expected_status: 'pending',
            });

            expect(result).toEqual({
                success: false,
                error: 'Dados insuficientes para calcular a comissão.',
            });
            expect(rpcCalls).toHaveLength(1);
        });
    });
});

describe('Story 1.3 characterization — Goal weight distribution (back TS)', () => {
    describe('validateDistributionWeights (frozen cases)', () => {
        it.each(goalsDistributionFixture.validateDistributionWeightsCases)(
            'case: $name',
            ({ userIds, weights, expectedValid }) => {
                expect(validateDistributionWeights(weights, userIds)).toBe(expectedValid);
            },
        );
    });

    describe('GoalsCommissionsService.applyScenarioToGoals (RPC handoff)', () => {
        beforeEach(() => {
            vi.clearAllMocks();
            mocked.requirePermission.mockResolvedValue({
                userId: ACTOR_ID,
                organizationId: ORG_ID,
            });
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('forwards explicit seller weights to crm_apply_goals_atomic', async () => {
            const customWeights = goalsDistributionFixture.distributionModalCases.customSplitThreeSellers.map(
                ({ user_id, weight }) => ({ user_id, weight }),
            );

            const { rpcCalls } = setupRpcMock({
                crm_apply_goals_atomic: [{ data: { success: true, updated: 3 }, error: null }],
            });

            const result = await applyScenarioToGoals(SCENARIO_ID, customWeights);

            expect(result).toEqual({ success: true });
            expect(rpcCalls).toEqual([
                {
                    fn: 'crm_apply_goals_atomic',
                    params: {
                        p_org: ORG_ID,
                        p_actor: ACTOR_ID,
                        p_scenario: SCENARIO_ID,
                        p_weights: customWeights,
                    },
                },
            ]);
        });

        it('forwards p_weights as null when customWeights is omitted (equal 1/N distribution in SQL)', async () => {
            const { rpcCalls } = setupRpcMock({
                crm_apply_goals_atomic: [{ data: { success: true, updated: 3 }, error: null }],
            });

            const result = await applyScenarioToGoals(SCENARIO_ID);

            expect(result).toEqual({ success: true });
            expect(rpcCalls[0].params.p_weights).toBeNull();
        });

        it('fails when RPC returns zero updated rows or unconfirmed success', async () => {
            setupRpcMock({
                crm_apply_goals_atomic: [
                    { data: { success: true, updated: 0 }, error: null },
                    { data: { success: false, updated: 3 }, error: null },
                ],
            });

            const zeroUpdated = await applyScenarioToGoals(SCENARIO_ID);
            expect(zeroUpdated).toEqual({
                success: false,
                error: 'Distribuição não confirmada. Recarregue e revise as metas.',
            });

            const unconfirmed = await applyScenarioToGoals(SCENARIO_ID);
            expect(unconfirmed).toEqual({
                success: false,
                error: 'Distribuição não confirmada. Recarregue e revise as metas.',
            });
        });
    });
});
