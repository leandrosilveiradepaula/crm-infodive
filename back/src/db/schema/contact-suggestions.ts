import { sql } from 'drizzle-orm';
import { check, pgPolicy, pgRole, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { profiles } from './profiles';

const crmApp = pgRole('crm_app').existing();
const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const userId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const activeMailUser = sql`EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = ${userId}
    AND actor.organization_id = ${organizationId} AND actor.status = 'active'
    AND actor.role IN ('admin', 'vendedor', 'operacoes'))`;

/** A sender seen in one User's mailbox (FR-7). Only name and address are kept (AD-14),
 * and only that User reads the row, Admins included. */
export const contactSuggestions = pgTable('contact_suggestions', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').default(organizationId).notNull().references(() => organizations.id, { onDelete: 'restrict' }),
    owner_id: uuid('owner_id').default(userId).notNull().references(() => profiles.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    status: text('status', { enum: ['pending', 'approved', 'rejected', 'ignored'] }).default('pending').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => {
    const own = sql`${table.organization_id} = ${organizationId} AND ${table.owner_id} = ${userId} AND ${activeMailUser}`;
    return [
        uniqueIndex('contact_suggestions_owner_email_unique').on(table.organization_id, table.owner_id, table.email),
        check('contact_suggestions_name_check', sql`length(btrim(${table.name})) BETWEEN 1 AND 200`),
        check('contact_suggestions_email_check', sql`${table.email} = lower(btrim(${table.email})) AND length(${table.email}) BETWEEN 3 AND 320`),
        check('contact_suggestions_status_check', sql`${table.status} IN ('pending', 'approved', 'rejected', 'ignored')`),
        pgPolicy('contact_suggestions_owner_read', { for: 'select', to: crmApp, using: own }),
        pgPolicy('contact_suggestions_owner_insert', { for: 'insert', to: crmApp, withCheck: own }),
        pgPolicy('contact_suggestions_owner_update', { for: 'update', to: crmApp, using: own, withCheck: own }),
    ];
}).enableRLS();

/** Addresses already decided by someone in the Organization: they are never suggested again,
 * to anyone. No column says whose mailbox the address came from. */
export const contactSuggestionBlocks = pgTable('contact_suggestion_blocks', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').default(organizationId).notNull().references(() => organizations.id, { onDelete: 'restrict' }),
    email: text('email').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => {
    const tenant = sql`${table.organization_id} = ${organizationId} AND ${activeMailUser}`;
    return [
        uniqueIndex('contact_suggestion_blocks_org_email_unique').on(table.organization_id, table.email),
        check('contact_suggestion_blocks_email_check', sql`${table.email} = lower(btrim(${table.email})) AND length(${table.email}) BETWEEN 3 AND 320`),
        pgPolicy('contact_suggestion_blocks_read', { for: 'select', to: crmApp, using: tenant }),
        pgPolicy('contact_suggestion_blocks_insert', { for: 'insert', to: crmApp, withCheck: tenant }),
    ];
}).enableRLS();
