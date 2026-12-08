import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DealProduct } from '@crm/back/contracts/deal';
import type { ColumnMapping } from '@crm/back/contracts/excel';
import type { Product } from '@crm/back/contracts/product';
import {
    applyDealProductFieldUpdate,
    calculateCostFromSalesPrice,
    calculateDealOverallMarginPercent,
    calculateSalesPriceFromCost,
    computeProductFinancialMetrics,
} from '@/utils/productFinancialCalculations';
import {
    applyCurrencyPricingEdit,
    type CurrencyPricingField,
} from '@/components/pipeline/product-row/currencyPricingEdit';
import {
    buildImportPreviewAndPayload,
    safeParseFloat,
    type ProductItem,
    type SpreadsheetRow,
} from '@/components/pipeline/importDealProductsHelpers';

const fixtureDir = resolve(__dirname, '../../../test/fixtures/characterization/deal-value');

function loadFixture<T>(fileName: string): T {
    return JSON.parse(readFileSync(resolve(fixtureDir, fileName), 'utf-8')) as T;
}

interface SalesPriceCase {
    id: string;
    description: string;
    cost: number;
    margin: number;
    expected: number;
}

interface CostFromPriceCase {
    id: string;
    price: number;
    margin: number;
    expected: number;
}

interface ProductMetricsCase {
    id: string;
    description: string;
    input: { cost?: number; unit_price?: number; quantity?: number; pricing_model?: string };
    expected: { totalCost: number; grossMargin: number; totalSales: number };
}

interface OverallMarginCase {
    id: string;
    totalCost: number;
    totalSales: number;
    expected: number;
}

interface FieldUpdateCase {
    id: string;
    description: string;
    current: DealProduct;
    field: string;
    value: unknown;
    expected?: Partial<DealProduct>;
    expectedUnitPriceIsInfinity?: boolean;
}

interface MarginPricingFixture {
    salesPriceFromCostCases: SalesPriceCase[];
    costFromSalesPriceCases: CostFromPriceCase[];
    productFinancialMetricsCases: ProductMetricsCase[];
    overallMarginPercentCases: OverallMarginCase[];
    fieldUpdateCases: FieldUpdateCase[];
}

interface CurrencyPricingStateInput {
    is_usd?: boolean;
    usd_cost?: number;
    exchange_rate?: number;
    present_in_usd?: boolean;
    is_bid?: boolean;
    cost: number;
    unit_price: number;
    margin: number;
}

interface CurrencyPricingCase {
    id: string;
    description: string;
    current: CurrencyPricingStateInput;
    field: CurrencyPricingField;
    value: unknown;
    expectedOk: boolean;
    expectedProduct?: Partial<CurrencyPricingStateInput>;
    expectedUndefinedFields?: Array<keyof CurrencyPricingStateInput>;
}

interface CurrencyPricingFixture {
    cases: CurrencyPricingCase[];
}

interface SafeParseFloatCase {
    id: string;
    input: unknown;
    expected: number;
}

interface BuildImportCase {
    id: string;
    description: string;
    params: {
        headers: string[];
        mapping: ColumnMapping;
        rows: SpreadsheetRow[];
        importPrices: boolean;
        importAsSingleUnit: boolean;
        isBundle: boolean;
        targetProduct?: ProductItem;
        selectedBundleProduct: (Partial<Product> & { id: string; name: string }) | null;
    };
    expectedPayload: Array<Partial<ProductItem>>;
}

interface ImportPricingFixture {
    safeParseFloatCases: SafeParseFloatCase[];
    buildImportCases: BuildImportCase[];
}

const marginFixture = loadFixture<MarginPricingFixture>('margin-pricing-cases.json');
const currencyFixture = loadFixture<CurrencyPricingFixture>('currency-pricing-cases.json');
const importFixture = loadFixture<ImportPricingFixture>('import-pricing-cases.json');

describe('characterization: margin and financial calculations (Story 1.1)', () => {
    it.each(marginFixture.salesPriceFromCostCases)(
        'calculateSalesPriceFromCost — $id: $description',
        (testCase) => {
            expect(calculateSalesPriceFromCost(testCase.cost, testCase.margin)).toBe(testCase.expected);
        },
    );

    it.each(marginFixture.costFromSalesPriceCases)(
        'calculateCostFromSalesPrice — $id',
        (testCase) => {
            expect(calculateCostFromSalesPrice(testCase.price, testCase.margin)).toBe(testCase.expected);
        },
    );

    it.each(marginFixture.productFinancialMetricsCases)(
        'computeProductFinancialMetrics — $id: $description',
        (testCase) => {
            expect(computeProductFinancialMetrics(testCase.input)).toEqual(testCase.expected);
        },
    );

    it.each(marginFixture.overallMarginPercentCases)(
        'calculateDealOverallMarginPercent — $id',
        (testCase) => {
            expect(calculateDealOverallMarginPercent(testCase.totalCost, testCase.totalSales)).toBe(testCase.expected);
        },
    );

    it.each(marginFixture.fieldUpdateCases)(
        'applyDealProductFieldUpdate — $id: $description',
        (testCase) => {
            const result = applyDealProductFieldUpdate(testCase.current, testCase.field, testCase.value);
            if (testCase.expectedUnitPriceIsInfinity) {
                expect(result.unit_price).toBe(Number.POSITIVE_INFINITY);
                return;
            }
            expect(result).toMatchObject(testCase.expected ?? {});
        },
    );
});

describe('characterization: USD and exchange rate pricing edits (Story 1.1)', () => {
    it.each(currencyFixture.cases)('$id — $description', (testCase) => {
        const result = applyCurrencyPricingEdit(testCase.current, testCase.field, testCase.value);
        expect(result.ok).toBe(testCase.expectedOk);
        if (result.ok && testCase.expectedProduct) {
            expect(result.product).toMatchObject(testCase.expectedProduct);
        }
        if (result.ok && testCase.expectedUndefinedFields) {
            for (const key of testCase.expectedUndefinedFields) {
                expect(result.product[key]).toBeUndefined();
            }
        }
    });
});

describe('characterization: deal product import pricing helpers (Story 1.1)', () => {
    it.each(importFixture.safeParseFloatCases)('safeParseFloat — $id', (testCase) => {
        expect(safeParseFloat(testCase.input)).toBe(testCase.expected);
    });

    it.each(importFixture.buildImportCases)(
        'buildImportPreviewAndPayload — $id: $description',
        (testCase) => {
            const { importPayload } = buildImportPreviewAndPayload({
                ...testCase.params,
                selectedBundleProduct: testCase.params.selectedBundleProduct as Product | null,
            });
            expect(importPayload).toHaveLength(testCase.expectedPayload.length);
            testCase.expectedPayload.forEach((expectedItem, idx) => {
                expect(importPayload[idx]).toMatchObject(expectedItem);
            });
        },
    );
});
