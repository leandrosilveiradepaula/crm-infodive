import { sql } from 'drizzle-orm';
import { check, index, integer, pgPolicy, pgRole, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { profiles } from './profiles';

const appRole = pgRole('crm_app').existing();
const organization = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const actor = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const ownScope = sql`organization_id = ${organization} AND actor_id = ${actor}
    AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = ${actor}
        AND actor.organization_id = ${organization} AND actor.status = 'active')`;

export const idempotencyKeys = pgTable('idempotency_keys', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(organization)
        .references(() => organizations.id, { onDelete: 'restrict' }),
    actor_id: uuid('actor_id').notNull().default(actor).references(() => profiles.id, { onDelete: 'restrict' }),
    operation: text('operation').notNull(),
    key_hash: text('key_hash').notNull(),
    request_hash: text('request_hash').notNull(),
    response_status: integer('response_status').notNull(),
    response_body: text('response_body').notNull(),
    expires_at: timestamp('expires_at', { withTimezone: true }).notNull().default(sql`now() + interval '24 hours'`),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
    uniqueIndex('idempotency_keys_scope_key_idx').on(table.organization_id, table.actor_id, table.operation, table.key_hash),
    index('idempotency_keys_expires_idx').on(table.expires_at),
    index('idempotency_keys_actor_idx').on(table.actor_id),
    check('idempotency_keys_operation_check', sql`length(${table.operation}) BETWEEN 1 AND 200`),
    check('idempotency_keys_hash_check', sql`${table.key_hash} ~ '^[a-f0-9]{64}$' AND ${table.request_hash} ~ '^[a-f0-9]{64}$'`),
    check('idempotency_keys_status_check', sql`${table.response_status} = 200 OR ${table.response_status} BETWEEN 400 AND 499`),
    pgPolicy('idempotency_keys_actor_read', { for: 'select', to: appRole, using: ownScope }),
    pgPolicy('idempotency_keys_actor_insert', { for: 'insert', to: appRole, withCheck: ownScope }),
    pgPolicy('idempotency_keys_expired_delete', {
        for: 'delete', to: appRole, using: sql`${ownScope} AND expires_at <= statement_timestamp()`,
    }),
]);
