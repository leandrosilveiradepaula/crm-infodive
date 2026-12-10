import type { PriceListCurrency } from './price-list-import';

export const SUPPLIER_BATCH_LIMIT = 100;
export const SUPPLIER_REFERENCE_LIMIT = 5;

export type SupplierCostReference = {
    batchId: string;
    listName: string;
    manufacturer: string;
    currency: PriceListCurrency;
    amount: string;
    uploadedAt: string;
};
type Batch = {
    id: string;
    organization_id: string;
    name: string;
    manufacturer: string;
    currency: PriceListCurrency | null;
    uploaded_at: string;
};
type Item = { batch_id: string; organization_id: string; product_id: string; amount: string | number | null };

/** Read-only projection. Missing costs are not references, and never erase a
 * previous quoted cost. No currency conversion or selling price is inferred. */
export function assembleSupplierCostReferences(org: string, productId: string, batches: Batch[], items: Item[]) {
    if (!org || !productId || batches.length > SUPPLIER_BATCH_LIMIT || items.length > SUPPLIER_BATCH_LIMIT) throw Error('SUPPLIER_SCOPE');
    const byBatch = new Map<string, Batch>();
    for (const batch of batches) {
        if (batch.organization_id !== org || byBatch.has(batch.id) ||
            (batch.currency !== 'BRL' && batch.currency !== 'USD') ||
            !Number.isFinite(Date.parse(batch.uploaded_at))) throw Error('SUPPLIER_SCOPE');
        byBatch.set(batch.id, batch);
    }
    const refs = new Map<string, SupplierCostReference>();
    for (const item of items) {
        const batch = byBatch.get(item.batch_id);
        if (!batch || item.organization_id !== org || item.product_id !== productId ||
            refs.has(item.batch_id)) throw Error('SUPPLIER_SCOPE');
        if (item.amount === null) continue;
        const amount = String(item.amount);
        // Stored numeric(14,2) may gain an integer digit when input rounds up.
        if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?$/.test(amount) || !/[1-9]/.test(amount) || !batch.currency) throw Error('SUPPLIER_AMOUNT');
        refs.set(batch.id, {batchId:batch.id,listName:batch.name,manufacturer:batch.manufacturer,
            currency:batch.currency,amount,uploadedAt:batch.uploaded_at});
    }
    // Preserve deterministic order from the database (most recent first).
    return { references:batches.flatMap(batch=>refs.has(batch.id)?[refs.get(batch.id)!]:[]).slice(0,SUPPLIER_REFERENCE_LIMIT), matched:refs.size };
}
