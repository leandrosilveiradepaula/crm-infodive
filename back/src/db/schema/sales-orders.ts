import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, numeric, pgPolicy, pgRole, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { CommissionSnapshot } from '../../contracts/commission-rules';
import type { OpportunityItemInput } from '../../contracts/opportunity-item';
import type { OrderBillingEntity, OrderInstallmentRecord, OrderStatus } from '../../contracts/order';
import { accounts } from './accounts';
import { products } from './catalog';
import { opportunities } from './opportunities';
import { opportunityItems } from './opportunity-items';
import { organizations } from './organizations';
import { profiles } from './profiles';
import { storedFiles } from './stored-files';

const app = pgRole('crm_app').existing();
const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const user = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const actorHasRole = (roles: string) => sql`EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = ${user}
    AND actor.organization_id = ${org} AND actor.status = 'active' AND actor.role IN (${sql.raw(roles)}))`;

export const salesOrders = pgTable('sales_orders', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    /** Null only for an Order created outside a closing. */
    deal_id: uuid('deal_id').references(() => opportunities.id, { onDelete: 'restrict' }),
    distributor_id: uuid('distributor_id').references(() => accounts.id, { onDelete: 'restrict' }),
    status: text('status').$type<OrderStatus>().notNull().default('pedido_gerado'),
    billing_entity: text('billing_entity').$type<OrderBillingEntity>().notNull(),
    /** Always BRL, like the Item prices it adds up. */
    total: numeric('total', { precision: 14, scale: 2 }).notNull(),
    created_by: uuid('created_by').notNull().default(user).references(() => profiles.id, { onDelete: 'restrict' }),
    /** True for the exceptional Order the Admin creates outside a closing. */
    is_manual: boolean('is_manual').notNull().default(false),
    /** Commission rules of the day the Order was created by a win; null for Orders created before or by hand. */
    commission_snapshot: jsonb('commission_snapshot').$type<CommissionSnapshot>(),
    revision: integer('revision').notNull().default(1),
    billed_at: timestamp('billed_at', { withTimezone: true }),
    invoice_file_id: uuid('invoice_file_id').references(() => storedFiles.id, { onDelete: 'restrict' }),
    invoice_number: text('invoice_number'),
    delivered_at: timestamp('delivered_at', { withTimezone: true }),
    /** Set when the Order is cancelled with its sale (FR-43). */
    cancelled_at: timestamp('cancelled_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => {
    const tenant = sql`${table.organization_id} = ${org}`;
    const ownDeal = sql`EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = ${table.deal_id}
        AND deal.organization_id = ${org} AND deal.owner_id = ${user})`;
    const wonDeal = sql`EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = ${table.deal_id}
        AND deal.organization_id = ${org} AND deal.stage = 'won'
        AND (${actorHasRole("'admin'")} OR (${actorHasRole("'vendedor'")} AND deal.owner_id = ${user})))`;
    const distributorInOrganization = sql`(${table.distributor_id} IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = ${table.distributor_id} AND account.organization_id = ${org}))`;
    const dealInOrganization = sql`(${table.deal_id} IS NULL OR EXISTS (
        SELECT 1 FROM public.deals deal WHERE deal.id = ${table.deal_id} AND deal.organization_id = ${org}))`;
    const lifecycleActor = sql`${tenant} AND ${actorHasRole("'admin', 'operacoes'")}`;
    return [
        uniqueIndex('sales_orders_deal_distributor_unique').on(table.deal_id, table.distributor_id)
            .where(sql`${table.deal_id} IS NOT NULL AND ${table.distributor_id} IS NOT NULL AND NOT ${table.is_manual}`),
        uniqueIndex('sales_orders_deal_without_distributor_unique').on(table.deal_id)
            .where(sql`${table.deal_id} IS NOT NULL AND ${table.distributor_id} IS NULL AND NOT ${table.is_manual}`),
        index('sales_orders_org_status_idx').on(table.organization_id, table.status),
        index('sales_orders_distributor_idx').on(table.distributor_id),
        index('sales_orders_invoice_file_idx').on(table.invoice_file_id),
        check('sales_orders_invoice_check', sql`(${table.invoice_file_id} IS NULL) = (${table.invoice_number} IS NULL)`),
        check('sales_orders_invoice_number_check', sql`${table.invoice_number} ~ '^[1-9][0-9]{0,8}$'`),
        check('sales_orders_status_check', sql`${table.status} IN ('pedido_gerado', 'nf_emitida', 'entregue', 'cliente_pagou', 'distribuidor_pagou', 'comissao_paga')`),
        check('sales_orders_billing_entity_check', sql`${table.billing_entity} IN ('infodive', 'distributor')`),
        check('sales_orders_total_check', sql`${table.total} >= 0`),
        check('sales_orders_revision_check', sql`${table.revision} > 0`),
        pgPolicy('sales_orders_read', { for: 'select', to: app,
            using: sql`${tenant} AND (${actorHasRole("'admin', 'operacoes'")} OR (${actorHasRole("'vendedor'")} AND ${ownDeal}))` }),
        pgPolicy('sales_orders_closing_insert', { for: 'insert', to: app,
            withCheck: sql`${tenant} AND ${table.created_by} = ${user} AND ${table.status} = 'pedido_gerado' AND NOT ${table.is_manual}
                AND ${wonDeal} AND ${distributorInOrganization}` }),
        pgPolicy('sales_orders_manual_insert', { for: 'insert', to: app,
            withCheck: sql`${tenant} AND ${table.created_by} = ${user} AND ${table.status} = 'pedido_gerado' AND ${table.is_manual}
                AND ${actorHasRole("'admin'")} AND ${dealInOrganization} AND ${distributorInOrganization}` }),
        pgPolicy('sales_orders_lifecycle_update', { for: 'update', to: app, using: lifecycleActor, withCheck: lifecycleActor }),
        pgPolicy('sales_orders_draft_delete', { for: 'delete', to: app,
            using: sql`${tenant} AND ${actorHasRole("'admin'")} AND ${table.is_manual} AND ${table.status} = 'pedido_gerado'` }),
    ];
});

export const salesOrderItems = pgTable('sales_order_items', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    sales_order_id: uuid('sales_order_id').notNull().references(() => salesOrders.id, { onDelete: 'restrict' }),
    opportunity_item_id: uuid('opportunity_item_id').references(() => opportunityItems.id, { onDelete: 'restrict' }),
    product_id: uuid('product_id').references(() => products.id, { onDelete: 'restrict' }),
    sku: text('sku'),
    name: text('name').notNull(),
    quantity: integer('quantity').notNull(),
    pricing_model: text('pricing_model').$type<OpportunityItemInput['pricing_model']>().notNull(),
    is_optional: boolean('is_optional').notNull(),
    category: text('category').$type<'hardware' | 'software' | 'services'>(),
    unit_price: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
    unit_cost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
    margin_bps: integer('margin_bps'),
    position: integer('position').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => {
    const tenant = sql`${table.organization_id} = ${org}`;
    // The Order policy already limits which Orders this actor sees.
    const visibleOrder = sql`EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = ${table.sales_order_id}
        AND parent.organization_id = ${org})`;
    const closingOrder = sql`EXISTS (SELECT 1 FROM public.sales_orders parent
        JOIN public.deals deal ON deal.id = parent.deal_id AND deal.organization_id = ${org}
        WHERE parent.id = ${table.sales_order_id} AND parent.organization_id = ${org} AND parent.created_by = ${user}
        AND deal.stage = 'won' AND (${actorHasRole("'admin'")} OR (${actorHasRole("'vendedor'")} AND deal.owner_id = ${user})))`;
    const draftOrder = sql`EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = ${table.sales_order_id}
        AND parent.organization_id = ${org} AND parent.is_manual AND parent.status = 'pedido_gerado') AND ${actorHasRole("'admin'")}`;
    return [
        index('sales_order_items_order_idx').on(table.sales_order_id),
        index('sales_order_items_product_idx').on(table.product_id),
        index('sales_order_items_opportunity_item_idx').on(table.opportunity_item_id),
        check('sales_order_items_name_check', sql`length(btrim(${table.name})) BETWEEN 1 AND 200`),
        check('sales_order_items_quantity_check', sql`${table.quantity} BETWEEN 1 AND 100000`),
        check('sales_order_items_recurrence_check', sql`${table.pricing_model} IN ('one_time', 'monthly', 'annual')`),
        check('sales_order_items_amount_check', sql`${table.unit_price} >= 0 AND ${table.unit_cost} >= 0`),
        check('sales_order_items_category_check', sql`${table.category} IN ('hardware', 'software', 'services')`),
        pgPolicy('sales_order_items_read', { for: 'select', to: app, using: sql`${tenant} AND ${visibleOrder}` }),
        pgPolicy('sales_order_items_closing_insert', { for: 'insert', to: app, withCheck: sql`${tenant} AND ${closingOrder}` }),
        pgPolicy('sales_order_items_manual_insert', { for: 'insert', to: app, withCheck: sql`${tenant} AND ${draftOrder}` }),
        pgPolicy('sales_order_items_draft_delete', { for: 'delete', to: app, using: sql`${tenant} AND ${draftOrder}` }),
    ];
});

export const salesOrderInstallments = pgTable('sales_order_installments', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    sales_order_id: uuid('sales_order_id').notNull().references(() => salesOrders.id, { onDelete: 'restrict' }),
    /** Always BRL, as read from the invoice. */
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    due_date: date('due_date').notNull(),
    /** What was received so far; the balance is amount minus this. */
    received_amount: numeric('received_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    status: text('status').$type<OrderInstallmentRecord['status']>().notNull().default('pending'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => {
    const tenant = sql`${table.organization_id} = ${org}`;
    // The Order policy already limits which Orders this actor sees.
    const visibleOrder = sql`EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = ${table.sales_order_id}
        AND parent.organization_id = ${org})`;
    return [
        index('sales_order_installments_order_idx').on(table.sales_order_id),
        check('sales_order_installments_amount_check', sql`${table.amount} > 0`),
        check('sales_order_installments_status_check', sql`${table.status} IN ('pending', 'partial', 'paid')`),
        check('sales_order_installments_received_check', sql`(${table.status} = 'pending' AND ${table.received_amount} = 0)
            OR (${table.status} = 'partial' AND ${table.received_amount} > 0 AND ${table.received_amount} < ${table.amount})
            OR (${table.status} = 'paid' AND ${table.received_amount} = ${table.amount})`),
        pgPolicy('sales_order_installments_read', { for: 'select', to: app, using: sql`${tenant} AND ${visibleOrder}` }),
        pgPolicy('sales_order_installments_invoice_insert', { for: 'insert', to: app,
            withCheck: sql`${tenant} AND ${visibleOrder} AND ${actorHasRole("'admin', 'operacoes'")} AND ${table.status} = 'pending'` }),
        pgPolicy('sales_order_installments_payment_update', { for: 'update', to: app,
            using: sql`${tenant} AND ${visibleOrder} AND ${actorHasRole("'admin', 'operacoes'")}`,
            withCheck: sql`${tenant} AND ${visibleOrder} AND ${actorHasRole("'admin', 'operacoes'")}` }),
    ];
});

export type SalesOrderRow = typeof salesOrders.$inferSelect;
