import { sql } from 'drizzle-orm';
import { check, integer, pgPolicy, pgRole, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { profiles } from './profiles';

const crmApp = pgRole('crm_app').existing();
const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const userId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const activeActor = (role: 'admin' | 'vendedor' | 'operacoes') => sql`EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = ${organizationId} AND actor.status = 'active' AND actor.role = ${sql.raw(`'${role}'`)})`;
const activeAdmin = activeActor('admin');

export const commissionRules = pgTable('commission_rules', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').default(organizationId).notNull().references(() => organizations.id, { onDelete: 'restrict' }),
    seller_id: uuid('seller_id').notNull().references(() => profiles.id, { onDelete: 'restrict' }),
    category: text('category', { enum: ['hardware', 'software', 'services'] }).notNull(),
    account_classification: text('account_classification', { enum: ['new', 'base'] }).notNull(),
    rate_bps: integer('rate_bps').notNull(),
    revision: integer('revision').default(0).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    uniqueIndex('commission_rules_seller_category_classification_unique').on(table.organization_id, table.seller_id, table.category, table.account_classification),
    check('commission_rules_category_check', sql`${table.category} IN ('hardware', 'software', 'services')`),
    check('commission_rules_classification_check', sql`${table.account_classification} IN ('new', 'base')`),
    check('commission_rules_rate_check', sql`${table.rate_bps} BETWEEN 0 AND 10000`),
    check('commission_rules_revision_check', sql`${table.revision} >= 0`),
    pgPolicy('commission_rules_admin_read', { for: 'select', to: crmApp,
        using: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}` }),
    // Calculating a commission needs the rates of its owner: Operations reads all, a Seller only their own.
    // Listing and editing the rules stays Admin-only in the service.
    pgPolicy('commission_rules_calculation_read', { for: 'select', to: crmApp,
        using: sql`${table.organization_id} = ${organizationId}
            AND (${activeActor('operacoes')} OR (${table.seller_id} = ${userId} AND ${activeActor('vendedor')}))` }),
    pgPolicy('commission_rules_admin_insert', { for: 'insert', to: crmApp,
        withCheck: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}
            AND EXISTS (SELECT 1 FROM public.profiles AS seller WHERE seller.id = ${table.seller_id}
                AND seller.organization_id = ${organizationId} AND seller.role = 'vendedor' AND seller.status = 'active')` }),
    pgPolicy('commission_rules_admin_update', { for: 'update', to: crmApp,
        using: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}`,
        withCheck: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}` }),
    pgPolicy('commission_rules_admin_delete', { for: 'delete', to: crmApp,
        using: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}` }),
]).enableRLS();

export type CommissionRuleRow = typeof commissionRules.$inferSelect;
