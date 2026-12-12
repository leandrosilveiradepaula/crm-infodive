import { describe, expect, it } from 'vitest';
import { MAX_QUOTE_IMPORT_ROWS, quoteItemImportSchema, type QuoteImportRow } from '../src/contracts/quote-item-import';
import { priceOpportunityItem } from '../src/domain/opportunity-item';
import { prepareQuoteItem } from '../src/domain/quote-item-import';
import { catalogError } from '../src/services/ProductService';

const row: QuoteImportRow = {
    line: 2, sku: ' SYN-001 ', name: 'Synthetic router', quantity: '2', cost: '400,00', margin: '20', price: '', exchange_rate: '', category: 'hardware',
};
const priced = (change: Partial<QuoteImportRow>) => priceOpportunityItem(prepareQuoteItem({ ...row, ...change }).item);

describe('quote item import rows (Story 6.4)', () => {
    it('keeps the trimmed SKU and prices cost and margin like a typed Item', () => {
        const { item, sku } = prepareQuoteItem(row);
        expect(sku).toBe('SYN-001');
        expect(item).toMatchObject({ name: 'Synthetic router', quantity: 2, cost_cents: 40_000, margin_bps: 2_000,
            explicit_price_cents: null, pricing_model: 'one_time', is_optional: false, distributor_id: null });
        expect(priceOpportunityItem(item).unit_price_cents).toBe(50_000);
    });

    it('uses an explicit unit price without needing a cost', () => {
        expect(priced({ cost: '', margin: '', price: '137,00' }).unit_price_cents).toBe(13_700);
    });

    it.each([
        ['1.234,56', 123_456], ['450,75', 45_075], ['1234.56', 123_456], ['1,234.56', 123_456],
        ['R$ 1.234,56', 123_456], ['R$ 400,00', 40_000],
    ])('reads the cost %s the way the current import does', (cost, cents) => {
        expect(prepareQuoteItem({ ...row, cost }).item.cost_cents).toBe(cents);
    });

    it('accepts a percent sign on the margin and defaults a blank quantity to 1', () => {
        expect(prepareQuoteItem({ ...row, margin: '12,5%', quantity: ' ' }).item).toMatchObject({ margin_bps: 1_250, quantity: 1 });
    });

    it('names the Item after the row, then the catalog Product, then the SKU', () => {
        expect(prepareQuoteItem(row, 'Catalog name').item.name).toBe('Synthetic router');
        expect(prepareQuoteItem({ ...row, name: '' }, 'Catalog name').item.name).toBe('Catalog name');
        expect(prepareQuoteItem({ ...row, name: '' }).item.name).toBe('SYN-001');
        expect(prepareQuoteItem({ ...row, sku: '' }).sku).toBeNull();
    });

    it.each([
        [{ name: '', sku: '' }, 'Informe o nome ou o SKU'],
        [{ quantity: '1,5' }, 'quantidade'],
        [{ quantity: '0' }, 'quantidade'],
        [{ cost: 'a combinar' }, 'Custo unitário inválido'],
        [{ cost: '10,999' }, 'duas casas'],
        [{ margin: '100' }, 'menor que 100%'],
        [{ price: '-1' }, 'Confira'],
    ])('rejects %o with a reason', (change, reason) => {
        expect(() => prepareQuoteItem({ ...row, ...change })).toThrow(new RegExp(reason, 'i'));
    });

    it.each([
        [{ margin: '' }, 'Informe o preço unitário'],
        [{ price: '500' }, 'margem ou o preço'],
        [{ cost: '' }, 'Informe o custo'],
    ])('never infers a margin or a price for %o', (change, reason) => {
        expect(() => priced(change)).toThrow(reason);
    });

    it('limits the batch and requires unique spreadsheet lines in the server contract', () => {
        const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ ...row, line: index + 1 }));
        expect(quoteItemImportSchema.safeParse({ revision: 1, rows: rows(MAX_QUOTE_IMPORT_ROWS) }).success).toBe(true);
        expect(quoteItemImportSchema.safeParse({ revision: 1, rows: rows(MAX_QUOTE_IMPORT_ROWS + 1) }).success).toBe(false);
        expect(quoteItemImportSchema.safeParse({ revision: 1, rows: [row, row] }).success).toBe(false);
        expect(quoteItemImportSchema.safeParse({ revision: 1, rows: [] }).success).toBe(false);
        expect(quoteItemImportSchema.safeParse({ revision: 1, rows: [{ ...row, product_id: 'x' }] }).success).toBe(false);
    });

    // ON DELETE RESTRICT surfaces as 23001 on PostgreSQL 18 and 23503 before it.
    it.each(['23001', '23503'])('reports a Product linked to an Item as a conflict (%s)', code => {
        expect(() => catalogError({ cause: { code } })).toThrow('possui vínculos');
    });

    describe('category of an Item outside the catalog (Story 13.4)', () => {
        it.each([['Hardware', 'hardware'], [' software ', 'software'], ['Serviços', 'services'], ['servicos', 'services']])(
            'reads %s as %s', (typed, expected) => {
                expect(prepareQuoteItem({ ...row, category: typed }).item.category).toBe(expected);
            });

        it.each(['', 'licença', 'peça'])('rejects a row without a valid category: "%s"', typed => {
            expect(() => prepareQuoteItem({ ...row, category: typed })).toThrow('categoria do Item');
        });

        it('ignores the sheet category when the SKU is in the catalog: the Product decides', () => {
            expect(prepareQuoteItem({ ...row, category: '' }, 'Catalog name', true).item.category).toBeNull();
        });
    });
});
