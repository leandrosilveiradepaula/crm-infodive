import { createHash } from 'node:crypto';
import { CrmApiError } from '../contracts/api-rpc';
import { priceListInputSchema } from '../contracts/catalog';
import type { PriceListInput, PriceListPreviewRow, PriceListSummary } from '../contracts/price-list-import';
import { assembleSupplierCostReferences } from '../contracts/supplier-cost-references';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { previewCatalogImport, unitCostCents } from '../domain/catalog';
import * as repository from '../repositories/catalog-repository';
import { appendAuditEvent } from '../repositories/audit-events-repository';
import { authorizeCatalog, catalogError, productSnapshot } from './ProductService';

export type PriceList = PriceListSummary;
function parse(input: PriceListInput) {
    const result = priceListInputSchema.safeParse(input);
    if (!result.success) throw new CrmApiError('CRM_VALIDATION', input.rows?.length > 500 ? 'Máximo de 500 itens por importação.' : 'Dados da importação inválidos.');
    return result.data;
}
function importHash(input: PriceListInput) {
    // File labels and allowNew do not change the imported contents. This receipt
    // persists beyond the 24h request cache and deduplicates a new upload intent.
    return createHash('sha256').update(JSON.stringify({ manufacturer: input.manufacturer.toLowerCase(), currency: input.currency, rows: input.rows })).digest('hex');
}
export function createPriceListService(deps: { runWithActor?: typeof withActor } = {}) {
    const run = deps.runWithActor ?? withActor;
    async function confirmInTransaction(actor: Actor, tx: ActorTransaction, input: PriceListInput, expected: PriceListPreviewRow[]) {
        authorizeCatalog(actor, 'costs:create');
        authorizeCatalog(actor, 'products:edit');
        const valid = parse(input);
        if (valid.allowNew) authorizeCatalog(actor, 'products:create');
        await repository.lockCatalog(tx);
        const hash = importHash(valid);
        const previous = await repository.findImportByHash(tx, hash);
        if (previous) return { success: true as const, id: previous.id, total: previous.total_products, created: previous.created_products };
        const preview = previewCatalogImport(valid, await repository.listCatalogProducts(tx));
        if (JSON.stringify(preview) !== JSON.stringify(expected)) throw new CrmApiError('CRM_CONFLICT', 'O catálogo mudou desde a prévia. Gere uma nova prévia antes de confirmar.');
        const created = preview.filter(row => row.disposition === 'create').length;
        const list = await repository.insertCostList(tx, { content_hash: hash, name: valid.name, manufacturer: valid.manufacturer, file_name: valid.fileName, currency: valid.currency, total_products: preview.length, created_products: created });
        const items = [];
        for (const [index, row] of preview.entries()) {
            let productId = row.product_id;
            if (!productId) {
                const product = await repository.insertCatalogProduct(tx, { name: row.name, sku: row.sku, brand: valid.manufacturer, category: row.category });
                productId = product.id;
                await appendAuditEvent(tx, { action: 'product.created', entity: 'products', entity_id: product.id, before: null, after: productSnapshot(product) });
            }
            items.push({ batch_id: list.id, product_id: productId, line_no: index + 1, sku: row.sku, name: row.name, category: row.category, amountCents: row.amount === null ? null : unitCostCents(row.amount), disposition: row.disposition });
        }
        await repository.insertCostItems(tx, items);
        await appendAuditEvent(tx, { action: 'cost_price_list.imported', entity: 'cost_price_lists', entity_id: list.id, before: null,
            after: { name: list.name, currency: list.currency, total: list.total_products, created } });
        return { success: true as const, id: list.id, total: list.total_products, created };
    }
    return {
        confirmInTransaction,
        async confirm(actor: Actor, input: PriceListInput, expected: PriceListPreviewRow[]) {
            authorizeCatalog(actor, 'costs:create');
            try { return await run(actor, tx => confirmInTransaction(actor, tx, input, expected)); } catch (error) { return catalogError(error); }
        },
        async preview(actor: Actor, input: PriceListInput) {
            authorizeCatalog(actor, 'costs:create');
            authorizeCatalog(actor, 'products:edit');
            const valid = parse(input);
            if (valid.allowNew) authorizeCatalog(actor, 'products:create');
            return run(actor, async tx => ({ success: true as const, data: previewCatalogImport(valid, await repository.listCatalogProducts(tx)) }));
        },
        async list(actor: Actor) {
            authorizeCatalog(actor, 'costs:read');
            return run(actor, async tx => {
                const { rows, total } = await repository.listCostLists(tx);
                return { success: true as const, total, data: rows.map(row => ({ id: row.id, name: row.name, manufacturer: row.manufacturer,
                    file_name: row.file_name, currency: row.currency, uploaded_at: row.created_at.toISOString(), total_products: row.total_products, created_products: row.created_products })) };
            });
        },
        async items(actor: Actor, id: string) {
            authorizeCatalog(actor, 'costs:read');
            return run(actor, async tx => ({ success: true as const, data: await repository.listCostItems(tx, id) }));
        },
        async references(actor: Actor, id: string) {
            authorizeCatalog(actor, 'costs:read');
            return run(actor, async tx => {
                const { product, batches, items, total } = await repository.listSupplierReferences(tx, id);
                const result = assembleSupplierCostReferences(product.organization_id, id, batches, items);
                return { success: true as const, data: result.references, matched: result.matched, scanned: batches.length, total };
            });
        },
    };
}
