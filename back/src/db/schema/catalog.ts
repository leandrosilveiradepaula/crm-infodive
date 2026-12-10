import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, numeric, pgPolicy, pgRole, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { profiles } from './profiles';
import type { PriceListCurrency } from '../../contracts/price-list-import';

const app = pgRole('crm_app').existing();
const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const user = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const admin = sql`EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = ${user} AND actor.organization_id = ${org} AND actor.status = 'active' AND actor.role = 'admin')`;
const active = sql`EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = ${user} AND actor.organization_id = ${org} AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor', 'operacoes'))`;
const timestamps = () => ({ created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(), updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow() });

export const products = pgTable('products', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    name: text('name').notNull(), sku: text('sku').notNull(), brand: text('brand').notNull(),
    category: text('category').notNull().default('Hardware'), subcategory: text('subcategory'),
    description: text('description').notNull().default(''), icon: text('icon').notNull().default('Server'),
    show_sku_on_proposal: boolean('show_sku_on_proposal').notNull().default(true), ...timestamps(),
}, table => [
    unique('products_org_id_unique').on(table.organization_id, table.id),
    uniqueIndex('products_org_sku_unique').on(table.organization_id, sql`lower(${table.sku})`),
    index('products_org_name_idx').on(table.organization_id, table.name),
    check('products_fields_check', sql`length(btrim(${table.name})) BETWEEN 1 AND 500 AND length(btrim(${table.sku})) BETWEEN 1 AND 300 AND length(btrim(${table.brand})) BETWEEN 1 AND 200 AND length(btrim(${table.category})) BETWEEN 1 AND 200`),
    pgPolicy('products_read', { for: 'select', to: app, using: sql`${table.organization_id} = ${org} AND ${active}` }),
    pgPolicy('products_insert', { for: 'insert', to: app, withCheck: sql`${table.organization_id} = ${org} AND ${admin}` }),
    pgPolicy('products_update', { for: 'update', to: app, using: sql`${table.organization_id} = ${org} AND ${admin}`, withCheck: sql`${table.organization_id} = ${org} AND ${admin}` }),
    pgPolicy('products_delete', { for: 'delete', to: app, using: sql`${table.organization_id} = ${org} AND ${admin}` }),
]);

/** Append-only import receipt; list metadata is the immutable history. */
export const costPriceLists = pgTable('cost_price_lists', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    imported_by: uuid('imported_by').notNull().default(user).references(() => profiles.id, { onDelete: 'restrict' }),
    content_hash: text('content_hash').notNull(), name: text('name').notNull(), manufacturer: text('manufacturer').notNull(),
    file_name: text('file_name').notNull(), currency: text('currency').$type<PriceListCurrency | null>(),
    total_products: integer('total_products').notNull(), created_products: integer('created_products').notNull(), ...timestamps(),
}, table => [
    unique('cost_price_lists_org_id_unique').on(table.organization_id, table.id),
    unique('cost_price_lists_org_hash_unique').on(table.organization_id, table.content_hash),
    index('cost_price_lists_org_created_idx').on(table.organization_id, table.created_at, table.id),
    check('cost_price_lists_currency_check', sql`${table.currency} IS NULL OR ${table.currency} IN ('BRL', 'USD')`),
    check('cost_price_lists_counts_check', sql`${table.total_products} BETWEEN 1 AND 500 AND ${table.created_products} BETWEEN 0 AND ${table.total_products}`),
    check('cost_price_lists_hash_check', sql`${table.content_hash} ~ '^[a-f0-9]{64}$'`),
    pgPolicy('cost_price_lists_read', { for: 'select', to: app, using: sql`${table.organization_id} = ${org} AND ${active}` }),
    pgPolicy('cost_price_lists_insert', { for: 'insert', to: app, withCheck: sql`${table.organization_id} = ${org} AND ${table.imported_by} = ${user} AND ${admin}` }),
]);

export const costPriceListItems = pgTable('cost_price_list_items', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    batch_id: uuid('batch_id').notNull(), product_id: uuid('product_id').notNull(), line_no: integer('line_no').notNull(),
    sku: text('sku').notNull(), name: text('name').notNull(), category: text('category').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }), disposition: text('disposition').$type<'existing' | 'create'>().notNull(), ...timestamps(),
}, table => [
    foreignKey({ columns: [table.organization_id, table.batch_id], foreignColumns: [costPriceLists.organization_id, costPriceLists.id] }).onDelete('restrict'),
    foreignKey({ columns: [table.organization_id, table.product_id], foreignColumns: [products.organization_id, products.id] }).onDelete('restrict'),
    unique('cost_price_list_items_batch_line_unique').on(table.batch_id, table.line_no),
    unique('cost_price_list_items_batch_product_unique').on(table.batch_id, table.product_id),
    index('cost_price_list_items_org_product_idx').on(table.organization_id, table.product_id, table.batch_id),
    check('cost_price_list_items_amount_check', sql`${table.amount} IS NULL OR ${table.amount} > 0`),
    check('cost_price_list_items_line_check', sql`${table.line_no} BETWEEN 1 AND 500`),
    check('cost_price_list_items_disposition_check', sql`${table.disposition} IN ('existing', 'create')`),
    pgPolicy('cost_price_list_items_read', { for: 'select', to: app, using: sql`${table.organization_id} = ${org} AND ${active}` }),
    pgPolicy('cost_price_list_items_insert', { for: 'insert', to: app, withCheck: sql`${table.organization_id} = ${org} AND ${admin}` }),
]);
export type CatalogProductRow = typeof products.$inferSelect;
