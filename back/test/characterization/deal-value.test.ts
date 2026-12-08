import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    calculateDealTotalCost,
    calculateDealValue,
    getRecurringPricingMultiplier,
    type ProductPriceItem,
} from '../../src/contracts/dealCalculations';

interface DealValueFixtureCase {
    id: string;
    description: string;
    products: ProductPriceItem[];
    expectedDealValue: number;
    expectedTotalCost: number;
}

interface DealValueFixtureFile {
    description: string;
    cases: DealValueFixtureCase[];
}

const fixturePath = resolve(
    __dirname,
    '../../../test/fixtures/characterization/deal-value/deal-value-cases.json',
);
const fixture = JSON.parse(readFileSync(fixturePath, 'utf-8')) as DealValueFixtureFile;

describe('characterization: calculateDealValue and calculateDealTotalCost (Story 1.1)', () => {
    it.each(fixture.cases)('$id — $description', (testCase) => {
        expect(calculateDealValue(testCase.products)).toBe(testCase.expectedDealValue);
        expect(calculateDealTotalCost(testCase.products)).toBe(testCase.expectedTotalCost);
    });

    it('freezes recurring multiplier mapping for all pricing models', () => {
        expect(getRecurringPricingMultiplier('monthly')).toBe(12);
        expect(getRecurringPricingMultiplier('annual')).toBe(1);
        expect(getRecurringPricingMultiplier('one_time')).toBe(1);
        expect(getRecurringPricingMultiplier(null)).toBe(1);
        expect(getRecurringPricingMultiplier(undefined)).toBe(1);
    });
});
