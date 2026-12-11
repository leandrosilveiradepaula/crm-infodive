import { sql } from 'drizzle-orm';
import { check, index, pgPolicy, pgRole, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';

const crmAppRole = pgRole('crm_app').existing();
const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const currentUserId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;

// SELECT has only tenant isolation, so this write check reads the actor without
// recursively evaluating the INSERT/UPDATE policies. The role comes from the DB.
const activeAdmin = sql`EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = ${currentUserId}
      AND actor.organization_id = ${currentOrganizationId}
      AND actor.status = 'active' AND actor.role = 'admin'
)`;

export const profiles = pgTable(
    'profiles',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        organization_id: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'restrict' }),
        name: text('name').notNull(),
        email: text('email').notNull(),
        role: text('role', { enum: ['admin', 'vendedor', 'operacoes'] }).notNull(),
        status: text('status', { enum: ['active', 'archived'] }).default('active').notNull(),
        phone: text('phone'),
        theme_preference: text('theme_preference', { enum: ['light', 'dark'] }),
        auth_user_id: text('auth_user_id').unique(),
        ms_oid: uuid('ms_oid').unique(),
        last_login_at: timestamp('last_login_at', { withTimezone: true }),
        created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('profiles_organization_id_idx').on(table.organization_id),
        uniqueIndex('profiles_email_lower_unique').on(sql`lower(${table.email})`),
        check('profiles_name_not_blank', sql`length(btrim(${table.name})) > 0`),
        check('profiles_email_not_blank', sql`length(btrim(${table.email})) > 0 AND ${table.email} = btrim(${table.email})`),
        check('profiles_role_check', sql`${table.role} IN ('admin', 'vendedor', 'operacoes')`),
        check('profiles_status_check', sql`${table.status} IN ('active', 'archived')`),
        check('profiles_theme_preference_check', sql`${table.theme_preference} IS NULL OR ${table.theme_preference} IN ('light', 'dark')`),
        check('profiles_identity_pair_check', sql`(${table.auth_user_id} IS NULL AND ${table.ms_oid} IS NULL)
            OR (${table.auth_user_id} IS NOT NULL AND length(btrim(${table.auth_user_id})) > 0 AND ${table.ms_oid} IS NOT NULL)`),
        pgPolicy('profiles_tenant_read', {
            for: 'select', to: crmAppRole,
            using: sql`${table.organization_id} = ${currentOrganizationId}`,
        }),
        pgPolicy('profiles_admin_insert', {
            for: 'insert', to: crmAppRole,
            withCheck: sql`${table.organization_id} = ${currentOrganizationId} AND ${activeAdmin}`,
        }),
        // Self-service edits (name, phone, theme). A trigger in migration 0041 refuses
        // changes to role, status, email, organization and id unless the actor is an active admin.
        pgPolicy('profiles_self_update', {
            for: 'update', to: crmAppRole,
            using: sql`${table.id} = ${currentUserId} AND ${table.organization_id} = ${currentOrganizationId}`,
            withCheck: sql`${table.id} = ${currentUserId} AND ${table.organization_id} = ${currentOrganizationId}`,
        }),
        pgPolicy('profiles_admin_update', {
            for: 'update', to: crmAppRole,
            using: sql`${table.organization_id} = ${currentOrganizationId} AND ${activeAdmin}`,
            withCheck: sql`${table.organization_id} = ${currentOrganizationId} AND ${activeAdmin}`,
        }),
    ],
);

export type Profile = typeof profiles.$inferSelect;
