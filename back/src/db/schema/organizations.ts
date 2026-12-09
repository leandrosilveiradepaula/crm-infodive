import { sql } from 'drizzle-orm';
import { pgPolicy, pgRole, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const crmAppRole = pgRole('crm_app').existing();

const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;

export const organizations = pgTable(
    'organizations',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: text('name').notNull(),
        slug: text('slug').notNull().unique(),
        created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        pgPolicy('organizations_tenant_isolation', {
            as: 'permissive',
            for: 'all',
            to: crmAppRole,
            using: sql`${table.id} = ${currentOrganizationId}`,
            withCheck: sql`${table.id} = ${currentOrganizationId}`,
        }),
    ],
);

export type Organization = typeof organizations.$inferSelect;
export type NewOrganization = typeof organizations.$inferInsert;
