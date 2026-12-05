import { describe, expect, it } from 'vitest';
import { applyCurrencyPricingEdit, isCurrencyPricingField, type CurrencyPricingField } from '../src/components/pipeline/product-row/currencyPricingEdit';
import { normalizeDealProductCurrencyFields } from '@crm/back/contracts/dealProductCurrencyPayload';

const base = { cost: 400, unit_price: 500, margin: 20, is_usd: false, usd_cost: undefined as number | undefined, exchange_rate: undefined as number | undefined, present_in_usd: false, is_bid: false };
const usd = { ...base, is_usd: true, usd_cost: 80, exchange_rate: 5, present_in_usd: true };
function edit(current: typeof base, field: CurrencyPricingField, value: unknown) {
    const result = applyCurrencyPricingEdit(current, field, value);
    if (!result.ok) throw Error(result.error);
    return result.product;
}

describe('explicit opportunity currency edits', () => {
    it.each([undefined, 0])('never fabricates a rate or erases the BRL snapshot on USD activation (legacy cost %s)', usd_cost => {
        const next = edit({ ...base, usd_cost }, 'is_usd', true);
        expect(next).toMatchObject({ is_usd: true, cost: 400, unit_price: 500, exchange_rate: undefined, usd_cost: undefined, present_in_usd: false });
        expect(normalizeDealProductCurrencyFields(next)).toEqual({ is_usd: true, exchange_rate: null, usd_cost: null, present_in_usd: false });
        expect(edit(next, 'exchange_rate', 5.2)).toMatchObject({ cost: 400, unit_price: 500, usd_cost: undefined });
    });
    it.each([0, -1, NaN, Infinity])('clears invalid legacy rate on explicit currency activation (%s)', exchange_rate => {
        const next = edit({ ...base, exchange_rate }, 'is_usd', true);
        expect(next).toMatchObject({ exchange_rate: undefined, cost: 400, unit_price: 500, present_in_usd: false });
        expect(normalizeDealProductCurrencyFields(next).exchange_rate).toBeNull();
    });
    it('derives an existing BRL cost only using a valid explicit rate', () => {
        expect(edit({ ...base, exchange_rate: 5, usd_cost: 0 }, 'is_usd', true)).toMatchObject({ exchange_rate: 5, usd_cost: 80, cost: 400, unit_price: 500 });
    });
    it('clears a rate as NULL and keeps prior financial values', () => {
        const next = edit(usd, 'exchange_rate', null);
        expect(next).toMatchObject({ is_usd: true, exchange_rate: undefined, cost: 400, unit_price: 500, present_in_usd: false });
        expect(normalizeDealProductCurrencyFields(next).exchange_rate).toBeNull();
    });
    it('clears USD cost without calculating a fictitious zero cost', () => {
        const next = edit(usd, 'usd_cost', null);
        expect(next).toMatchObject({ usd_cost: undefined, cost: 400, unit_price: 500 });
        expect(normalizeDealProductCurrencyFields(next).usd_cost).toBeNull();
    });
    it('applies explicit rate and USD cost with the existing margin calculation', () => {
        const next = edit(edit(base, 'is_usd', true), 'usd_cost', 100);
        expect(next).toMatchObject({ cost: 400, unit_price: 500, exchange_rate: undefined });
        expect(edit(next, 'exchange_rate', 5.2)).toMatchObject({ cost: 520, unit_price: 650 });
        expect(edit(usd, 'exchange_rate', 5.5)).toMatchObject({ cost: 440, unit_price: 550 });
    });
    it('distinguishes explicit zero USD cost from clearing an input', () => {
        expect(edit(usd, 'usd_cost', 0)).toMatchObject({ usd_cost: 0, cost: 0, unit_price: 0 });
    });
    it('does not reprice BRL or BID modes', () => {
        expect(edit(base, 'exchange_rate', 5.2)).toMatchObject({ cost: 400, unit_price: 500 });
        expect(edit({ ...usd, is_bid: true }, 'exchange_rate', 7)).toMatchObject({ cost: 400, unit_price: 500 });
        expect(edit(usd, 'is_usd', false)).toMatchObject({ cost: 400, unit_price: 500, present_in_usd: false });
    });
    it.each([0, -1, NaN, Infinity, '5', ''])('rejects invalid explicit exchange rate %s', value => {
        expect(applyCurrencyPricingEdit(usd, 'exchange_rate', value).ok).toBe(false);
    });
    it.each([-1, NaN, Infinity, '5', ''])('rejects invalid USD cost %s', value => {
        expect(applyCurrencyPricingEdit(usd, 'usd_cost', value).ok).toBe(false);
    });
    it.each([100, 101, NaN, Infinity])('rejects non-finite or invalid price result with margin %s', margin => {
        expect(applyCurrencyPricingEdit({ ...usd, margin }, 'usd_cost', 90).ok).toBe(false);
    });
    it('does not mutate the input object and does not accept forged mode', () => {
        const frozen = Object.freeze({ ...usd });
        expect(edit(frozen, 'exchange_rate', 6).cost).toBe(480);
        expect(frozen.cost).toBe(400);
        expect(applyCurrencyPricingEdit(frozen, 'is_usd', 'true').ok).toBe(false);
        expect(isCurrencyPricingField('margin')).toBe(false);
    });
});
