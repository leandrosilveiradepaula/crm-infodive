import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, integer, numeric, pgPolicy, pgRole, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { OpportunityItemInput } from '../../contracts/opportunity-item';
import { accounts } from './accounts';
import { products } from './catalog';
import { opportunities } from './opportunities';

const app = pgRole('crm_app').existing();
const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const actor = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;

export const opportunityItems = pgTable('opportunity_items', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org),
    deal_id: uuid('deal_id').notNull().references(() => opportunities.id, { onDelete: 'restrict' }),
    parent_id: uuid('parent_id'),
    distributor_id: uuid('distributor_id').references(() => accounts.id, { onDelete: 'restrict' }),
    product_id: uuid('product_id').references(() => products.id, { onDelete: 'restrict' }),
    sku: text('sku'),
    /** Keeps the spreadsheet order of Items created in the same transaction. */
    position: bigint('position', { mode: 'number' }).generatedAlwaysAsIdentity(),
    name: text('name').notNull(),
    quantity: integer('quantity').notNull(),
    pricing_model: text('pricing_model').$type<OpportunityItemInput['pricing_model']>().notNull(),
    is_optional: boolean('is_optional').notNull(),
    category: text('category').$type<'hardware' | 'software' | 'services'>(),
    /** Set only when the Opportunity is won: an optional Item counts toward the value once it was bought. */
    purchased: boolean('purchased').notNull().default(false),
    is_bid: boolean('is_bid').notNull(),
    cost_currency: text('cost_currency').$type<'BRL' | 'USD'>().notNull(),
    present_in_usd: boolean('present_in_usd').notNull(),
    cost: numeric('cost', { precision: 14, scale: 2 }),
    usd_cost: numeric('usd_cost', { precision: 14, scale: 2 }),
    exchange_rate: numeric('exchange_rate', { precision: 12, scale: 6 }),
    margin_bps: integer('margin_bps'),
    explicit_price: numeric('explicit_price', { precision: 14, scale: 2 }),
    effective_cost: numeric('effective_cost', { precision: 14, scale: 2 }).notNull(),
    unit_price: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, table => {
    const tenant = sql`${table.organization_id} = ${org}`;
    const visibleDeal = sql`EXISTS (SELECT 1 FROM public.deals deal
        WHERE deal.id = ${table.deal_id} AND deal.organization_id = ${org})`;
    const editableDeal = sql`${tenant} AND EXISTS (SELECT 1 FROM public.deals deal
        JOIN public.profiles profile ON profile.id = ${actor} AND profile.organization_id = ${org}
        WHERE deal.id = ${table.deal_id} AND deal.organization_id = ${org}
          AND deal.stage IN ('qualification','proposal','negotiation')
          AND profile.status = 'active' AND (profile.role = 'admin' OR (profile.role = 'vendedor' AND deal.owner_id = profile.id)))`;
    const distributorInOrganization = sql`(${table.distributor_id} IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = ${table.distributor_id}
        AND account.organization_id = ${org} AND account.relationship_type = 'Distribuidor'))`;
    const productInOrganization = sql`(${table.product_id} IS NULL OR EXISTS (
        SELECT 1 FROM public.products product WHERE product.id = ${table.product_id}
        AND product.organization_id = ${org}))`;
    return [
        unique('opportunity_items_org_deal_id_unique').on(table.organization_id, table.deal_id, table.id),
        foreignKey({ name: 'opportunity_items_parent_fk',
            columns: [table.organization_id, table.deal_id, table.parent_id],
            foreignColumns: [table.organization_id, table.deal_id, table.id] }).onDelete('restrict'),
        index('opportunity_items_parent_idx').on(table.organization_id, table.deal_id, table.parent_id),
        index('opportunity_items_product_idx').on(table.product_id),
        check('opportunity_items_sku_check', sql`length(btrim(${table.sku})) BETWEEN 1 AND 300`),
        index('opportunity_items_distributor_idx').on(table.distributor_id),
        check('opportunity_items_name_check', sql`length(btrim(${table.name})) BETWEEN 1 AND 200`),
        check('opportunity_items_quantity_check', sql`${table.quantity} BETWEEN 1 AND 100000`),
        check('opportunity_items_recurrence_check', sql`${table.pricing_model} IN ('one_time', 'monthly', 'annual')`),
        check('opportunity_items_price_input_check', sql`(${table.margin_bps} IS NULL AND ${table.explicit_price} IS NOT NULL)
            OR (${table.margin_bps} BETWEEN -1000000 AND 9999 AND ${table.explicit_price} IS NULL AND ${table.margin_bps} IS NOT NULL)`),
        check('opportunity_items_numeric_check', sql`${table.cost} >= 0 AND ${table.usd_cost} >= 0 AND ${table.explicit_price} >= 0
            AND ${table.effective_cost} >= 0 AND ${table.unit_price} >= 0 AND ${table.exchange_rate} > 0`),
        check('opportunity_items_category_check', sql`${table.category} IN ('hardware', 'software', 'services')
            AND (${table.product_id} IS NOT NULL OR ${table.category} IS NOT NULL)`),
        check('opportunity_items_currency_check', sql`${table.cost_currency} IN ('BRL', 'USD')`),
        check('opportunity_items_usd_presentation_check', sql`NOT ${table.present_in_usd} OR (${table.cost_currency} = 'USD' AND ${table.exchange_rate} IS NOT NULL)`),
        pgPolicy('opportunity_items_read', { for: 'select', to: app, using: sql`${tenant} AND ${visibleDeal}` }),
        pgPolicy('opportunity_items_insert', { for: 'insert', to: app, withCheck: sql`${editableDeal} AND ${distributorInOrganization} AND ${productInOrganization}` }),
        pgPolicy('opportunity_items_update', { for: 'update', to: app, using: editableDeal,
            withCheck: sql`${editableDeal} AND ${distributorInOrganization}` }),
        pgPolicy('opportunity_items_remove', { for: 'delete', to: app, using: editableDeal }),
    ];
});
export type OpportunityItemRow = typeof opportunityItems.$inferSelect;
