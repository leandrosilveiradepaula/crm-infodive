import { describe, expect, it } from 'vitest';
import commissionFixture from '../../test/fixtures/characterization/commission/commission-calculation.cases.json';
import goalsDistributionFixture from '../../test/fixtures/characterization/commission/goals-distribution.cases.json';

import { frozenCommissionValue } from '../src/contracts/commissionCalculator';
import { validateDistributionWeights } from '../src/contracts/goal-mutation-validation';
import type { Deal, DealProduct } from '../src/contracts/deal';
import type { Profile } from '../src/contracts/profile';
import { calculateDealCommission } from './helpers/legacy-commission';

const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEAL_ID = '33333333-3333-4333-8333-333333333333';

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
});
