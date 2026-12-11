import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgPolicy, pgRole, pgTable, text, timestamp, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { storedFiles } from './stored-files';

const crmAppRole = pgRole('crm_app').existing();

const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const activeAdmin = sql`EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = ${currentOrganizationId}
      AND actor.status = 'active' AND actor.role = 'admin')`;

export const organizations = pgTable(
    'organizations',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: text('name').notNull(),
        slug: text('slug').notNull().unique(),
        support_email: text('support_email').default('').notNull(),
        cnpj: text('cnpj').default('').notNull(),
        ie: text('ie').default('').notNull(),
        street: text('street').default('').notNull(),
        number: text('number').default('').notNull(),
        complement: text('complement').default('').notNull(),
        neighborhood: text('neighborhood').default('').notNull(),
        city: text('city').default('').notNull(),
        state: text('state').default('').notNull(),
        zip: text('zip').default('').notNull(),
        primary_color: text('primary_color'),
        secondary_color: text('secondary_color'),
        logo_file_id: uuid('logo_file_id').references((): AnyPgColumn => storedFiles.id, { onDelete: 'restrict' }),
        /** FR-43 (D2): the Admin turns sale cancellation on; it starts off. */
        allow_sale_cancellation: boolean('allow_sale_cancellation').default(false).notNull(),
        revision: integer('revision').default(0).notNull(),
        created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('organizations_name_not_blank', sql`length(btrim(${table.name})) BETWEEN 1 AND 200`),
        check('organizations_revision_check', sql`${table.revision} >= 0`),
        check('organizations_primary_color_check', sql`${table.primary_color} IS NULL OR ${table.primary_color} ~ '^#[0-9a-fA-F]{6}$'`),
        check('organizations_secondary_color_check', sql`${table.secondary_color} IS NULL OR ${table.secondary_color} ~ '^#[0-9a-fA-F]{6}$'`),
        pgPolicy('organizations_tenant_isolation', {
            as: 'permissive',
            for: 'select',
            to: crmAppRole,
            using: sql`${table.id} = ${currentOrganizationId}`,
        }),
        pgPolicy('organizations_admin_update', {
            for: 'update', to: crmAppRole,
            using: sql`${table.id} = ${currentOrganizationId} AND ${activeAdmin}`,
            withCheck: sql`${table.id} = ${currentOrganizationId} AND ${activeAdmin}`,
        }),
    ],
);

export type Organization = typeof organizations.$inferSelect;
export type NewOrganization = typeof organizations.$inferInsert;
