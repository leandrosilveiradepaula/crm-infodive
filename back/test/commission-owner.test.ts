import { describe, expect, it } from 'vitest';
import fixture from '../../test/fixtures/characterization/commission/commission-calculation.cases.json';
import type { CommissionRule } from '../src/contracts/commission-rules';
import { buildCommissionSnapshot, calculateOwnerCommission, calculateSnapshotCommission, commissionCategoryFor, totalPredictedCommission } from '../src/domain/commission';

const OWNER = '22222222-2222-4222-8222-222222222222';
const OTHER = '11111111-1111-4111-8111-111111111111';

/** The percentages of the Story 1.3 fixture, as rows of the rules table. */
function rulesOf(sellerId: string, rates: typeof fixture.defaultRules = fixture.defaultRules): CommissionRule[] {
    return (['hardware', 'software', 'services'] as const).flatMap((category) =>
        (['new', 'base'] as const).map((classification, index) => ({
            id: `${sellerId.slice(0, 24)}${category.length}${index}`.padEnd(36, '0'),
            seller_id: sellerId, category, account_classification: classification,
            rate_bps: Math.round(Number(rates[category][classification]) * 100), revision: 0,
        })));
}
/** Hardware sold at 10.000 with cost 7.000, twice: the pipeline case of Story 1.3. */
const items = [{ unitPriceCents: 1_000_000, costCents: 700_000, quantity: 2, pricingModel: 'one_time', productCategory: 'Hardware' }];

describe('commission of the Opportunity owner (Story 9.2)', () => {
    it('applies only the rules of the owner, even when other sellers have richer ones', () => {
        const rich = rulesOf(OTHER).map((rule) => ({ ...rule, rate_bps: 5000 }));
        const rules = [...rich, ...rulesOf(OWNER)];
        expect(calculateOwnerCommission({ ownerId: OWNER, isNewAccount: false, items, rules })).toBe(37_920);
        expect(calculateOwnerCommission({ ownerId: OTHER, isNewAccount: false, items, rules })).toBe(237_000);
    });

    it('uses the new-Account rate when the Opportunity is marked as one', () => {
        expect(calculateOwnerCommission({ ownerId: OWNER, isNewAccount: true, items, rules: rulesOf(OWNER) })).toBe(56_880);
    });

    it('falls back to the 2% reserve for an owner without rules', () => {
        expect(calculateOwnerCommission({ ownerId: OWNER, isNewAccount: false, items, rules: rulesOf(OTHER) })).toBe(9_480);
    });

    it.each([
        ['Hardware', 'hardware'], ['produto', 'hardware'], ['Software', 'software'], ['Licenciamento', 'software'],
        ['Serviço', 'services'], ['SERVIÇOS', 'services'], ['services', 'services'], ['Categoria livre', 'hardware'], [null, 'hardware'],
    ])('reads the Product category %s as %s', (category, expected) => {
        expect(commissionCategoryFor(category)).toBe(expected);
    });

    it('sums the open forecast by probability and keeps the won amount apart, as the header froze it', () => {
        expect(totalPredictedCommission([
            { stage: 'proposal', probability: 50, commissionCents: 37_920 },
            { stage: 'won', probability: 100, commissionCents: 56_880 },
            { stage: 'lost', probability: 0, commissionCents: 99_999 },
        ])).toEqual({ projected_cents: 18_960, won_cents: 56_880 });
    });

    it('rounds the weighted sum once, half up', () => {
        expect(totalPredictedCommission([
            { stage: 'proposal', probability: 50, commissionCents: 1 },
            { stage: 'proposal', probability: 50, commissionCents: 1 },
            { stage: 'qualification', probability: 30, commissionCents: 5 },
        ])).toEqual({ projected_cents: 3, won_cents: 0 });
    });

    it('keeps the rules of the day and calculates with them, whatever the current rules say (Story 13.5)', () => {
        const kept = buildCommissionSnapshot({ ownerId: OWNER, isNewAccount: false, rules: rulesOf(OWNER), campaigns: [] });
        expect(kept).toMatchObject({ version: 1, owner_id: OWNER, account_classification: 'base', deduction_bps: 2100 });
        const changed = rulesOf(OWNER).map(rule => ({ ...rule, rate_bps: 5_000 }));
        expect(calculateSnapshotCommission(items, kept)).toBe(calculateOwnerCommission({ ownerId: OWNER, isNewAccount: false, items, rules: rulesOf(OWNER) }));
        expect(calculateSnapshotCommission(items, kept)).not.toBe(calculateOwnerCommission({ ownerId: OWNER, isNewAccount: false, items, rules: changed }));
    });
});
