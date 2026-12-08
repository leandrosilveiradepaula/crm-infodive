import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateDealValue, type ProductPriceItem } from '../../src/contracts/dealCalculations';
import { resolveCharacterizationPgDsn, validateLocalPostgresDsn } from './pg-harness';

interface ClosingProductFixture {
    key: string;
    name: string;
    sku: string;
    quantity: number;
    unit_price: number;
    cost: number;
    margin: number;
    pricing_model: 'one_time' | 'monthly' | 'annual';
    is_optional: boolean;
    parent_key: string | null;
    distributor_key: string | null;
}

interface ClosingOrderExpectation {
    distributorKey: string | null;
    billingEntity: 'infodive' | 'distributor';
    status: string;
    totalValue: number;
    itemCount: number;
}

interface DealClosingFixtureCase {
    id: string;
    description: string;
    billingType: 'direct' | 'indirect';
    products: ClosingProductFixture[];
    expectedFunnelValue: number;
    expectedOrders: ClosingOrderExpectation[];
    expectedClosingTotal: number;
    expectedFunnelVsOrderDifference: number;
}

interface DealClosingFixtureFile {
    description: string;
    cases: DealClosingFixtureCase[];
}

const closingFixturePath = resolve(
    __dirname,
    '../../../test/fixtures/characterization/closing/deal-closing-cases.json',
);
const closingFixture = JSON.parse(readFileSync(closingFixturePath, 'utf-8')) as DealClosingFixtureFile;

function toDealCalculationItems(products: ClosingProductFixture[]): ProductPriceItem[] {
    return products.map((item) => ({
        id: item.key,
        name: item.name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        cost: item.cost,
        margin: item.margin,
        pricing_model: item.pricing_model,
        is_optional: item.is_optional,
        parent_id: item.parent_key,
    }));
}

describe('characterization: disposable PostgreSQL DSN guard (Story 1.2)', () => {
    it.each([
        'postgresql://crm_ci:crm_ci@127.0.0.1:5432/crm_transactions_test',
        'postgres://crm_ci:crm_ci@localhost:5432/crm_transactions_test',
        'postgresql://crm_ci:crm_ci@LOCALHOST:54329/postgres',
    ])('accepts local disposable PostgreSQL DSN %s', (dsn) => {
        expect(validateLocalPostgresDsn(dsn).hostname.toLowerCase()).toMatch(/^(127\.0\.0\.1|localhost)$/);
        expect(resolveCharacterizationPgDsn({ CRM_CHARACTERIZATION_PG_DSN: dsn })).toBe(dsn);
    });

    it.each([
        'postgresql://user:pass@db.example.invalid:5432/postgres',
        'postgresql://user:pass@10.0.0.15:5432/crm_prod',
        'postgresql://user:pass@192.168.1.50:5432/postgres',
        'http://127.0.0.1:5432/postgres',
        'postgresql://user:pass@127.0.0.1:5432/',
        'not-a-url',
    ])('refuses unsafe or malformed DSN %s with CRM_PG_UNSAFE_TARGET instead of skipping', (dsn) => {
        expect(() => validateLocalPostgresDsn(dsn)).toThrow(/CRM_PG_UNSAFE_TARGET/);
        expect(() => resolveCharacterizationPgDsn({ CRM_CHARACTERIZATION_PG_DSN: dsn })).toThrow(
            /CRM_PG_UNSAFE_TARGET/,
        );
    });

    it('returns null when DSN is unset and not required, and throws when required', () => {
        expect(resolveCharacterizationPgDsn({})).toBeNull();
        expect(() =>
            resolveCharacterizationPgDsn({ CRM_CHARACTERIZATION_PG_REQUIRED: 'true' }),
        ).toThrow(/CRM_PG_REQUIRED/);
    });
});

describe('characterization: funnel calculateDealValue vs closing order total divergence — input for P2 (Story 1.2)', () => {
    it.each(closingFixture.cases)('$id — $description', (testCase) => {
        const funnelValue = calculateDealValue(toDealCalculationItems(testCase.products));
        const expectedOrdersSum = testCase.expectedOrders.reduce((acc, order) => acc + order.totalValue, 0);

        expect(funnelValue).toBe(testCase.expectedFunnelValue);
        expect(expectedOrdersSum).toBe(testCase.expectedClosingTotal);
        expect(expectedOrdersSum - funnelValue).toBe(testCase.expectedFunnelVsOrderDifference);
    });

    it('documents all named P2 divergence scenarios where funnel value differs from closing order total', () => {
        const p2DivergenceCases = closingFixture.cases.filter(
            (testCase) => testCase.expectedFunnelVsOrderDifference !== 0,
        );
        expect(p2DivergenceCases.map((testCase) => testCase.id)).toEqual([
            'p2-divergence-optional-items-included-in-order-total',
            'p2-divergence-monthly-recurrence-not-multiplied-by-12-in-order',
            'p2-divergence-combined-distributors-optional-monthly-hierarchy',
            'p2-divergence-all-optional-roots-max-scenario-vs-all-orders',
        ]);
    });
});
