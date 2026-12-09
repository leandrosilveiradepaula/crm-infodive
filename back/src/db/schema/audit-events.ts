import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgPolicy, pgRole, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { AuditEventInput } from '../../contracts/audit-event';
import { organizations } from './organizations';
import { profiles } from './profiles';

const appRole = pgRole('crm_app').existing();
const migratorRole = pgRole('crm_migrator').existing();
const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const currentUserId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;

export const auditEvents = pgTable('audit_events', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(currentOrganizationId)
        .references(() => organizations.id, { onDelete: 'restrict' }),
    actor_id: uuid('actor_id').notNull().default(currentUserId)
        .references(() => profiles.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entity_id: uuid('entity_id').notNull(),
    before: jsonb('before').$type<AuditEventInput['before']>(),
    after: jsonb('after').$type<AuditEventInput['after']>(),
    occurred_at: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('audit_events_organization_occurred_idx').on(table.organization_id, table.occurred_at),
    check('audit_events_action_check', sql`length(${table.action}) <= 120 AND ${table.action} ~ '^[a-z][a-z0-9_.]*$'`),
    check('audit_events_entity_check', sql`length(${table.entity}) <= 80 AND ${table.entity} ~ '^[a-z][a-z0-9_]*$'`),
    check('audit_events_before_object_check', sql`${table.before} IS NULL OR jsonb_typeof(${table.before}) = 'object'`),
    check('audit_events_after_object_check', sql`${table.after} IS NULL OR jsonb_typeof(${table.after}) = 'object'`),
    pgPolicy('audit_events_admin_read', {
        for: 'select', to: appRole,
        using: sql`${table.organization_id} = ${currentOrganizationId} AND EXISTS (
            SELECT 1 FROM public.profiles AS actor WHERE actor.id = ${currentUserId}
            AND actor.organization_id = ${currentOrganizationId} AND actor.status = 'active' AND actor.role = 'admin'
        )`,
    }),
    pgPolicy('audit_events_actor_insert', {
        for: 'insert', to: appRole,
        // The actor may have archived/demoted itself in this transaction. Its
        // identity still exists and must be recorded even after that change.
        withCheck: sql`${table.organization_id} = ${currentOrganizationId} AND ${table.actor_id} = ${currentUserId}
            AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = ${currentUserId}
                AND actor.organization_id = ${currentOrganizationId})`,
    }),
    pgPolicy('audit_events_identity_link_insert', {
        for: 'insert', to: migratorRole,
        // Sole owner exception for resolve_actor under FORCE RLS (AD-16).
        withCheck: sql`${table.action} = 'profile.identity_linked' AND ${table.entity} = 'profiles'
            AND ${table.entity_id} = ${table.actor_id}
            AND ${table.before} = '{"auth_linked":false,"microsoft_linked":false}'::jsonb
            AND ${table.after} = '{"auth_linked":true,"microsoft_linked":true}'::jsonb
            AND EXISTS (SELECT 1 FROM public.profiles AS linked WHERE linked.id = ${table.actor_id}
                AND linked.organization_id = ${table.organization_id} AND linked.status = 'active'
                AND linked.auth_user_id IS NOT NULL AND linked.ms_oid IS NOT NULL)`,
    }),
]);
