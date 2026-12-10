import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { CrmApiError } from '../contracts/api-rpc';
import type { Product } from '../contracts/product';
import type { ProductFields } from '../contracts/catalog';
import type { ActorTransaction } from '../db/actor';
import { products, costPriceLists, costPriceListItems, type CatalogProductRow } from '../db/schema';

const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
export const catalogScope = eq(products.organization_id, org);
export function serializeProduct(row: CatalogProductRow): Product {
    return { ...row, subcategory: row.subcategory ?? undefined, created_at: row.created_at.toISOString() };
}
export async function lockCatalog(tx: ActorTransaction): Promise<void> {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}::text, 55))`);
}
export async function listCatalogProducts(tx: ActorTransaction): Promise<Product[]> {
    const rows = await tx.select().from(products).where(catalogScope).orderBy(products.name, products.id).limit(1001);
    if (rows.length > 1000) throw new CrmApiError('CRM_VALIDATION', 'O catálogo excede o limite atual de 1.000 produtos.');
    return rows.map(serializeProduct);
}
export async function findCatalogProductsBySku(tx: ActorTransaction, skus: readonly string[]) {
    if (skus.length === 0) return [];
    return tx.select({ id: products.id, sku: sql<string>`lower(${products.sku})`, name: products.name })
        .from(products).where(and(catalogScope, inArray(sql`lower(${products.sku})`, [...skus])));
}

export async function findCatalogProduct(tx: ActorTransaction, id: string): Promise<Product> {
    const [row] = await tx.select().from(products).where(and(catalogScope, eq(products.id, id)));
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Produto não encontrado.');
    return serializeProduct(row);
}
export async function insertCatalogProduct(tx: ActorTransaction, input: ProductFields): Promise<Product> {
    if (!input.name || !input.sku || !input.brand) throw new CrmApiError('CRM_VALIDATION');
    const id = randomUUID();
    await tx.execute(sql`INSERT INTO ${products} (id, name, sku, brand, category, subcategory, description, icon, show_sku_on_proposal)
        VALUES (${id}::uuid, ${input.name}, ${input.sku}, ${input.brand}, ${input.category ?? 'Hardware'}, ${input.subcategory ?? null},
            ${input.description ?? ''}, ${input.icon ?? 'Server'}, ${input.show_sku_on_proposal ?? true})`);
    return findCatalogProduct(tx, id);
}
export async function updateCatalogProduct(tx: ActorTransaction, id: string, input: ProductFields): Promise<Product> {
    const [row] = await tx.update(products).set({ ...input, description: input.description === null ? '' : input.description,
        icon: input.icon === null ? 'Server' : input.icon, updated_at: new Date() }).where(and(catalogScope, eq(products.id, id))).returning();
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Produto não encontrado.');
    return serializeProduct(row);
}
export async function productHasCostLinks(tx: ActorTransaction, id: string): Promise<boolean> {
    const rows = await tx.select({ id: costPriceListItems.id }).from(costPriceListItems)
        .where(and(eq(costPriceListItems.organization_id, org), eq(costPriceListItems.product_id, id))).limit(1);
    return rows.length > 0;
}
export async function removeCatalogProduct(tx: ActorTransaction, id: string): Promise<void> {
    const rows = await tx.delete(products).where(and(catalogScope, eq(products.id, id))).returning({ id: products.id });
    if (!rows.length) throw new CrmApiError('CRM_NOT_FOUND', 'Produto não encontrado.');
}
export async function findImportByHash(tx: ActorTransaction, hash: string) {
    const [row] = await tx.select().from(costPriceLists).where(and(eq(costPriceLists.organization_id, org), eq(costPriceLists.content_hash, hash)));
    return row;
}
export async function insertCostList(tx: ActorTransaction, input: Pick<typeof costPriceLists.$inferInsert, 'content_hash' | 'name' | 'manufacturer' | 'file_name' | 'currency' | 'total_products' | 'created_products'>) {
    const id = randomUUID();
    await tx.execute(sql`INSERT INTO ${costPriceLists} (id, content_hash, name, manufacturer, file_name, currency, total_products, created_products)
        VALUES (${id}::uuid, ${input.content_hash}, ${input.name}, ${input.manufacturer}, ${input.file_name}, ${input.currency}, ${input.total_products}, ${input.created_products})`);
    const row = await findImportByHash(tx, input.content_hash);
    if (!row) throw new CrmApiError('CRM_INTERNAL');
    return row;
}
/** Only this boundary formats integer cents for PostgreSQL numeric(14,2). */
export function centsToNumeric(cents: bigint): string {
    return (cents / BigInt(100)).toString() + '.' + (cents % BigInt(100)).toString().padStart(2, '0');
}
export async function insertCostItems(tx: ActorTransaction, rows: Array<{
    batch_id: string; product_id: string; line_no: number; sku: string; name: string; category: string;
    amountCents: bigint | null; disposition: 'existing' | 'create';
}>) {
    const values = rows.map(row => sql`(${row.batch_id}::uuid, ${row.product_id}::uuid, ${row.line_no}, ${row.sku}, ${row.name}, ${row.category}, ${row.amountCents === null ? null : centsToNumeric(row.amountCents)}::numeric, ${row.disposition})`);
    await tx.execute(sql`INSERT INTO ${costPriceListItems} (batch_id, product_id, line_no, sku, name, category, amount, disposition) VALUES ${sql.join(values, sql`, `)}`);
}
export async function listCostLists(tx: ActorTransaction) {
    const rows = await tx.select().from(costPriceLists).where(eq(costPriceLists.organization_id, org))
        .orderBy(desc(costPriceLists.created_at), desc(costPriceLists.id)).limit(100);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(costPriceLists).where(eq(costPriceLists.organization_id, org));
    return { rows, total };
}
export async function listCostItems(tx: ActorTransaction, id: string) {
    const [list] = await tx.select().from(costPriceLists).where(and(eq(costPriceLists.organization_id, org), eq(costPriceLists.id, id)));
    if (!list) throw new CrmApiError('CRM_NOT_FOUND', 'Tabela de custo não encontrada.');
    const rows = await tx.select().from(costPriceListItems).where(and(eq(costPriceListItems.organization_id, org), eq(costPriceListItems.batch_id, id)))
        .orderBy(costPriceListItems.line_no).limit(500);
    if (rows.length !== list.total_products) throw new CrmApiError('CRM_INTERNAL');
    return rows;
}
export async function listSupplierReferences(tx: ActorTransaction, productId: string) {
    const product = await findCatalogProduct(tx, productId);
    const batches = await tx.select().from(costPriceLists)
        .where(and(eq(costPriceLists.organization_id, org), inArray(costPriceLists.currency, ['BRL', 'USD'])))
        .orderBy(desc(costPriceLists.created_at), desc(costPriceLists.id)).limit(100);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(costPriceLists)
        .where(and(eq(costPriceLists.organization_id, org), inArray(costPriceLists.currency, ['BRL', 'USD'])));
    const items = batches.length ? await tx.select().from(costPriceListItems).where(and(
        eq(costPriceListItems.organization_id, org), eq(costPriceListItems.product_id, productId),
        inArray(costPriceListItems.batch_id, batches.map(batch => batch.id)), isNotNull(costPriceListItems.amount))) : [];
    return { product, batches: batches.map(batch => ({ ...batch, uploaded_at: batch.created_at.toISOString() })), items, total };
}
