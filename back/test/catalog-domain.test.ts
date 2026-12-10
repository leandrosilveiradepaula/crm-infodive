import { describe, expect, it } from 'vitest';
import { unitCostCents, previewCatalogImport } from '../src/domain/catalog';
import { centsToNumeric } from '../src/repositories/catalog-repository';
import type { PriceListInput } from '../src/contracts/price-list-import';
import { productCreateSchema, priceListInputSchema } from '../src/contracts/catalog';
import { assembleSupplierCostReferences } from '../src/contracts/supplier-cost-references';

const input: PriceListInput = { name: 'Lista sintética', manufacturer: 'Marca', fileName: 'lista.csv', currency: 'BRL', allowNew: true,
    rows: [{ sku: '001', name: 'Produto', category: 'Hardware', amount: '1234.5650' }] };
describe('catalog money and preview rules', () => {
    it.each([['1234.5649', 123456n, '1234.56'], ['1234.5650', 123457n, '1234.57'], ['0.005', 1n, '0.01'],
        ['9999999999.9999', 1000000000000n, '10000000000.00'], ['12', 1200n, '12.00']])('rounds %s half up without floating point', (text, cents, decimal) => {
        expect(unitCostCents(text)).toBe(cents);
        expect(centsToNumeric(cents)).toBe(decimal);
    });
    it.each(['0.0001', '0.0049', '-1', '1e3', '1,20', 'NaN'])('rejects unrepresentable costs %s', value => {
        expect(() => unitCostCents(value)).toThrow();
    });
    it('preserves exact input in the preview and accepts catalog-only rows', () => {
        expect(previewCatalogImport(input, [])).toEqual([{ ...input.rows[0], product_id: null, catalog_name: null, disposition: 'create' }]);
        const catalog = { ...input, currency: null, rows: [{ ...input.rows[0], amount: null }] };
        expect(priceListInputSchema.parse(catalog)).toEqual(catalog);
        expect(previewCatalogImport(catalog, [])[0].amount).toBeNull();
    });
    it('reads a stored reference when rounding adds an integer digit', () => {
        const amount = centsToNumeric(unitCostCents('9999999999.9999'));
        const result = assembleSupplierCostReferences('org', 'product', [{ id: 'list', organization_id: 'org',
            name: 'Lista', manufacturer: 'Marca', currency: 'BRL', uploaded_at: '2026-12-01T12:00:00Z' }],
        [{ batch_id: 'list', organization_id: 'org', product_id: 'product', amount }]);
        expect(result.references[0].amount).toBe('10000000000.00');
    });
    it('rejects duplicate SKUs, unsupported currency and 501 rows', () => {
        for (const value of [{ ...input, currency: 'EUR' }, { ...input, rows: [input.rows[0], input.rows[0]] },
            { ...input, rows: Array.from({ length: 501 }, (_, i) => ({ ...input.rows[0], sku: String(i) })) }])
            expect(priceListInputSchema.safeParse(value).success).toBe(false);
    });
    it('requires creation consent and matching manufacturer for an existing SKU', () => {
        expect(() => previewCatalogImport({ ...input, allowNew: false }, [])).toThrow();
        expect(() => previewCatalogImport(input, [{ id: 'id', organization_id: 'org', sku: '001', name: 'P', brand: 'Outra', category: 'Hardware', description: '' }])).toThrow();
        expect(productCreateSchema.safeParse({ name: 'P', sku: '001', brand: 'Marca', organization_id: 'foreign' }).success).toBe(false);
    });
});
