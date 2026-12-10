import { sql } from 'drizzle-orm';
import { check, integer, numeric, pgPolicy, pgRole, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { profiles } from './profiles';

const crmApp = pgRole('crm_app').existing();
const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const userId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const activeAdmin = sql`EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = ${userId}
    AND actor.organization_id = ${organizationId} AND actor.status = 'active' AND actor.role = 'admin')`;
const activeSeller = sql`EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = ${userId}
    AND actor.organization_id = ${organizationId} AND actor.status = 'active' AND actor.role = 'vendedor')`;

export const sellerGoals = pgTable('seller_goals', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').default(organizationId).notNull().references(() => organizations.id, { onDelete: 'restrict' }),
    seller_id: uuid('seller_id').notNull().references(() => profiles.id, { onDelete: 'restrict' }),
    year: integer('year').notNull(),
    period: text('period', { enum: ['month', 'quarter', 'year'] }).notNull(),
    period_number: integer('period_number').notNull(),
    currency: text('currency', { enum: ['BRL', 'USD'] }).notNull(),
    target: numeric('target', { precision: 14, scale: 2 }).notNull(),
    revision: integer('revision').default(0).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    uniqueIndex('seller_goals_period_unique').on(table.organization_id, table.seller_id, table.year, table.period, table.period_number, table.currency),
    check('seller_goals_year_check', sql`${table.year} BETWEEN 1 AND 9999`),
    check('seller_goals_period_check', sql`(${table.period} = 'month' AND ${table.period_number} BETWEEN 1 AND 12)
        OR (${table.period} = 'quarter' AND ${table.period_number} BETWEEN 1 AND 4)
        OR (${table.period} = 'year' AND ${table.period_number} = 1)`),
    check('seller_goals_currency_check', sql`${table.currency} IN ('BRL', 'USD')`),
    check('seller_goals_target_check', sql`${table.target} >= 0`),
    check('seller_goals_revision_check', sql`${table.revision} >= 0`),
    pgPolicy('seller_goals_read', { for: 'select', to: crmApp,
        using: sql`${table.organization_id} = ${organizationId} AND (${activeAdmin} OR (${activeSeller} AND ${table.seller_id} = ${userId}))` }),
    pgPolicy('seller_goals_admin_insert', { for: 'insert', to: crmApp,
        withCheck: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}
            AND EXISTS (SELECT 1 FROM public.profiles AS seller WHERE seller.id = ${table.seller_id}
                AND seller.organization_id = ${organizationId} AND seller.role = 'vendedor' AND seller.status = 'active')` }),
    pgPolicy('seller_goals_admin_update', { for: 'update', to: crmApp,
        using: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}`,
        withCheck: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}` }),
    pgPolicy('seller_goals_admin_delete', { for: 'delete', to: crmApp,
        using: sql`${table.organization_id} = ${organizationId} AND ${activeAdmin}` }),
]).enableRLS();

export type SellerGoalRow = typeof sellerGoals.$inferSelect;
