import { z } from 'zod';
import type { OpportunityItemsSnapshot } from './opportunity-item';

export const MAX_QUOTE_IMPORT_ROWS = 5_000;
const cell = z.string().max(1_000);
const row = z.strictObject({
    line: z.number().int().positive().max(1_048_576),
    sku: cell,
    name: cell,
    quantity: cell,
    cost: cell,
    margin: cell,
    price: cell,
    exchange_rate: cell,
    /** hardware, software or serviços; read only when the SKU is not in the catalog. */
    category: cell.default(''),
});
export const quoteItemImportSchema = z.strictObject({
    revision: z.number().int().positive(),
    rows: z.array(row).min(1).max(MAX_QUOTE_IMPORT_ROWS).refine(
        rows => new Set(rows.map(entry => entry.line)).size === rows.length,
        'Os números de linha da planilha devem ser únicos.',
    ),
});
export const importOpportunityItemsArgsSchema = z.tuple([z.uuid(), quoteItemImportSchema]);
export type QuoteImportRow = z.infer<typeof row>;
export type QuoteItemImport = z.infer<typeof quoteItemImportSchema>;
export interface QuoteItemImportReport {
    snapshot: OpportunityItemsSnapshot;
    imported: number;
    rejected: Array<{ line: number; reason: string }>;
}
