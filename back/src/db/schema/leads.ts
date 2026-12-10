import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgPolicy, pgRole, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { LeadConversionReceipt, LeadStatus } from '../../contracts/lead';
import { organizations } from './organizations';
import { profiles } from './profiles';

const appRole = pgRole('crm_app').existing();
const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const currentUserId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;

const activeAdmin = sql`EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = ${currentUserId}
      AND actor.organization_id = ${currentOrganizationId}
      AND actor.status = 'active' AND actor.role = 'admin'
)`;

const activeSeller = sql`EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = ${currentUserId}
      AND actor.organization_id = ${currentOrganizationId}
      AND actor.status = 'active' AND actor.role = 'vendedor'
)`;

export const leads = pgTable(
    'leads',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        organization_id: uuid('organization_id')
            .notNull()
            .default(currentOrganizationId)
            .references(() => organizations.id, { onDelete: 'restrict' }),
        owner_id: uuid('owner_id')
            .notNull()
            .default(currentUserId)
            .references(() => profiles.id, { onDelete: 'restrict' }),
        company: text('company').notNull(),
        contact_name: text('contact_name').notNull(),
        email: text('email').notNull(),
        phone: text('phone'),
        status: text('status').$type<LeadStatus>().notNull().default('Novo'),
        interest: text('interest'),
        cnpj: text('cnpj'),
        ie: text('ie'),
        zip: text('zip'),
        street: text('street'),
        number: text('number'),
        complement: text('complement'),
        neighborhood: text('neighborhood'),
        city: text('city'),
        state: text('state'),
        conversion_receipt: jsonb('conversion_receipt').$type<LeadConversionReceipt>(),
        created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => {
        const ownerInOrganization = sql`EXISTS (
            SELECT 1 FROM public.profiles AS owner
            WHERE owner.id = ${table.owner_id}
              AND owner.organization_id = ${currentOrganizationId}
        )`;
        const roleScopedAccess = sql`${table.organization_id} = ${currentOrganizationId}
            AND (${activeAdmin} OR (${activeSeller} AND ${table.owner_id} = ${currentUserId}))`;
        const roleScopedWrite = sql`${table.organization_id} = ${currentOrganizationId}
            AND ${ownerInOrganization}
            AND (${activeAdmin} OR (${activeSeller} AND ${table.owner_id} = ${currentUserId}))`;

        return [
            index('leads_org_created_idx').on(table.organization_id, table.created_at, table.id),
            index('leads_org_owner_status_idx').on(table.organization_id, table.owner_id, table.status),
            check('leads_company_not_blank', sql`length(btrim(${table.company})) BETWEEN 1 AND 200`),
            check('leads_contact_name_not_blank', sql`length(btrim(${table.contact_name})) BETWEEN 1 AND 160`),
            check('leads_email_not_blank', sql`length(btrim(${table.email})) BETWEEN 3 AND 254 AND ${table.email} = btrim(${table.email})`),
            check('leads_status_check', sql`${table.status} IN ('Novo', 'Qualificado', 'Convertido', 'Perdido')`),
            check('leads_conversion_status_check', sql`${table.conversion_receipt} IS NULL OR ${table.status} = 'Convertido'`),
            check('leads_state_check', sql`${table.state} IS NULL OR ${table.state} ~ '^[A-Z]{2}$'`),
            pgPolicy('leads_role_scoped_read', {
                for: 'select',
                to: appRole,
                using: roleScopedAccess,
            }),
            pgPolicy('leads_role_scoped_insert', {
                for: 'insert',
                to: appRole,
                withCheck: roleScopedWrite,
            }),
            pgPolicy('leads_role_scoped_update', {
                for: 'update',
                to: appRole,
                using: roleScopedAccess,
                withCheck: roleScopedWrite,
            }),
            pgPolicy('leads_admin_unlinked_delete', {
                for: 'delete',
                to: appRole,
                using: sql`${table.organization_id} = ${currentOrganizationId} AND ${activeAdmin} AND ${table.status} <> 'Convertido'`,
            }),
        ];
    },
);

export type LeadRow = typeof leads.$inferSelect;
