import { describe, expect, it } from 'vitest';
import type { OpportunityItemInput, OpportunityItemRecord } from '../src/contracts/opportunity-item';
import { priceOpportunityItem, requireItemCategory, resolvePurchasedItemIds, totalOpportunityItems } from '../src/domain/opportunity-item';
import fixture from '../../test/fixtures/characterization/deal-value/deal-value-cases.json';

const baseItem: OpportunityItemInput = {
    name: 'Item sintético', quantity: 1, pricing_model: 'one_time', is_optional: false, category: 'hardware',
    parent_id: null, distributor_id: null, is_bid: false, is_usd: false, present_in_usd: false,
    cost_cents: 10_000, usd_cost_cents: null, exchange_rate: null, margin_bps: 2_000, explicit_price_cents: null,
};

describe('server opportunity pricing', () => {
    it.each([
        [50_000, 0, 50_000],
        [40_000, 2_000, 50_000],
        [10_000, 3_000, 14_286],
        [10_000, 9_980, 5_000_000],
        [10_000, 9_990, 10_000_000],
        [12_000, -2_000, 10_000],
    ])('prices cost %i cents with margin %i bps as %i cents', (cost_cents, margin_bps, expected) => {
        expect(priceOpportunityItem({ ...baseItem, cost_cents, margin_bps }).unit_price_cents).toBe(expected);
    });

    it('requires an explicit price without a margin and rejects margins from 100% and conflicting inputs', () => {
        expect(() => priceOpportunityItem({ ...baseItem, margin_bps: null })).toThrow('Informe o preço unitário');
        expect(() => priceOpportunityItem({ ...baseItem, margin_bps: 10_000, cost_cents: 0 })).toThrow('menor que 100%');
        expect(() => priceOpportunityItem({ ...baseItem, margin_bps: 12_000 })).toThrow('menor que 100%');
        expect(() => priceOpportunityItem({ ...baseItem, explicit_price_cents: 15_000 })).toThrow('margem ou o preço');
        expect(priceOpportunityItem({ ...baseItem, margin_bps: null, explicit_price_cents: 13_700 }).unit_price_cents).toBe(13_700);
    });

    it('preserves the BRL snapshot without FX and rounds converted cost before pricing', () => {
        const initial: OpportunityItemRecord = { id: 'item', purchased: false, ...priceOpportunityItem({
            ...baseItem, cost_cents: 50_000, margin_bps: 2_500, is_usd: true, usd_cost_cents: 12_050, exchange_rate: '5.45',
            present_in_usd: true,
        }) };
        expect(initial).toMatchObject({ effective_cost_cents: 65_673, unit_price_cents: 87_564, present_in_usd: true });
        const { id, purchased, ...fields } = initial;
        const withoutRate = priceOpportunityItem({ ...fields, exchange_rate: null }, initial);
        expect(withoutRate).toMatchObject({ effective_cost_cents: 65_673, unit_price_cents: 87_564, present_in_usd: false });
        expect(totalOpportunityItems([{ id, purchased, ...withoutRate }], 'BRL')).toBe(87_564);
        expect(totalOpportunityItems([initial], 'USD')).toBe(16_067);
        expect(() => totalOpportunityItems([{ id, purchased, ...withoutRate }], 'USD')).toThrow('câmbio por Item');
    });

    it('derives the USD cost on activation using supplied FX, and retains explicit BRL pricing for BID', () => {
        expect(priceOpportunityItem({ ...baseItem, is_usd: true, cost_cents: 50_000, exchange_rate: '5.37' }))
            .toMatchObject({ usd_cost_cents: 9_311, effective_cost_cents: 50_000, unit_price_cents: 62_500 });
        expect(priceOpportunityItem({ ...baseItem, is_usd: true, is_bid: true, cost_cents: 40_000,
            usd_cost_cents: 8_000, exchange_rate: '6.5', margin_bps: null, explicit_price_cents: 50_000 }))
            .toMatchObject({ effective_cost_cents: 40_000, unit_price_cents: 50_000 });
    });

    // The legacy fixture also covers orphan rows and subcentavo prices that the new schema cannot store.
    // Story 6.8 removed the "largest optional scenario" fallback: these two cases are asserted below with the new value.
    const valueRuleChanged = ['all-optional-roots-max-scenario-wins', 'zero-base-value-falls-back-to-optional-scenario'];
    const validStoredCases = fixture.cases.filter(({ id }) => id !== 'orphan-child-is-ignored' && id !== 'decimal-rounding-to-fixed-2'
        && !valueRuleChanged.includes(id));
    it.each(validStoredCases)('preserves the characterized funnel total for $id', testCase => {
        const items = testCase.products.map((product): OpportunityItemRecord => ({
            ...baseItem, purchased: false, id: product.id, quantity: product.quantity,
            parent_id: ('parent_id' in product ? product.parent_id : null) ?? null,
            is_optional: ('is_optional' in product && product.is_optional) || false,
            pricing_model: ('pricing_model' in product ? product.pricing_model : 'one_time') as OpportunityItemInput['pricing_model'],
            effective_cost_cents: Math.round((product.cost ?? 0) * 100),
            unit_price_cents: Math.round(product.unit_price * 100),
        }));
        expect(totalOpportunityItems(items, 'BRL')).toBe(Math.round(testCase.expectedDealValue * 100));
    });

    it('rejects item hierarchies with cycles', () => {
        const root = priceOpportunityItem(baseItem);
        expect(() => totalOpportunityItems([
            { ...root, purchased: false, id: 'parent', parent_id: 'child' },
            { ...root, purchased: false, id: 'child', parent_id: 'parent' },
        ], 'BRL')).toThrow('conter a si mesmo');
    });

    it('requires a category for an Item outside the catalog (Story 13.4)', () => {
        expect(() => requireItemCategory({ category: null }, false)).toThrow('Escolha a categoria');
        expect(() => requireItemCategory({ category: 'services' }, false)).not.toThrow();
        expect(() => requireItemCategory({ category: null }, true)).not.toThrow();
    });

    describe('single sale value (Story 6.8)', () => {
        const item = (id: string, over: Partial<OpportunityItemRecord>): OpportunityItemRecord => ({
            ...priceOpportunityItem({ ...baseItem, margin_bps: null, explicit_price_cents: 100_00 }), id, purchased: false, ...over,
        });

        it('counts a monthly Item as 12 months: R$ 5.000 + R$ 100/month = R$ 6.200', () => {
            const items = [item('pc', { unit_price_cents: 500_000 }), item('support', { unit_price_cents: 10_000, pricing_model: 'monthly' })];
            expect(totalOpportunityItems(items, 'BRL')).toBe(620_000);
        });

        it('leaves an optional Item out until it is bought, and brings its children with it', () => {
            const items = [
                item('base', { unit_price_cents: 1_000_00 }),
                item('opt', { unit_price_cents: 500_00, is_optional: true }),
                item('opt-child', { unit_price_cents: 20_00, parent_id: 'opt', pricing_model: 'monthly' }),
            ];
            expect(totalOpportunityItems(items, 'BRL')).toBe(1_000_00);
            const bought = items.map(row => row.id === 'opt' ? { ...row, purchased: true } : row);
            expect(totalOpportunityItems(bought, 'BRL')).toBe(1_000_00 + 500_00 + 240_00);
        });

        it.each([
            ['all-optional-roots-max-scenario-wins', 'nothing bought'],
            ['zero-base-value-falls-back-to-optional-scenario', 'nothing bought'],
        ])('values %s at zero when %s (was the largest optional scenario)', id => {
            const testCase = fixture.cases.find(candidate => candidate.id === id)!;
            const items = testCase.products.map((product): OpportunityItemRecord => item(product.id, {
                quantity: product.quantity, parent_id: ('parent_id' in product ? product.parent_id : null) ?? null,
                is_optional: ('is_optional' in product && product.is_optional) || false,
                pricing_model: ('pricing_model' in product ? product.pricing_model : 'one_time') as OpportunityItemInput['pricing_model'],
                unit_price_cents: Math.round(product.unit_price * 100),
            }));
            expect(totalOpportunityItems(items, 'BRL')).toBe(0);
        });

        it('accepts only top-level optional Items as bought and brings the descendants', () => {
            const items = [
                item('base', {}), item('opt', { is_optional: true }), item('opt-child', { parent_id: 'opt' }),
            ];
            expect(resolvePurchasedItemIds(items, ['opt']).sort()).toEqual(['opt', 'opt-child']);
            expect(resolvePurchasedItemIds(items, [])).toEqual([]);
            expect(() => resolvePurchasedItemIds(items, ['base'])).toThrow('opcional de nível mais alto');
            expect(() => resolvePurchasedItemIds(items, ['opt-child'])).toThrow('opcional de nível mais alto');
            expect(() => resolvePurchasedItemIds(items, ['other'])).toThrow('pertencer à Oportunidade');
        });
    });
});
