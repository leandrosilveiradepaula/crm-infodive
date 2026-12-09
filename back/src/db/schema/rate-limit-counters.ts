import { sql } from 'drizzle-orm';
import { check, index, integer, pgPolicy, pgRole, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const appRole = pgRole('crm_app').existing();
const ownScope = sql`scope = NULLIF(current_setting('app.rate_limit_scope', true), '')
    AND key_hash = NULLIF(current_setting('app.rate_limit_key', true), '')`;

/** Pre-authentication infrastructure: no organization or plaintext identifier. */
export const rateLimitCounters = pgTable('rate_limit_counters', {
    id: uuid('id').defaultRandom().primaryKey(),
    scope: text('scope').notNull(),
    key_hash: text('key_hash').notNull(),
    window_start: timestamp('window_start', { withTimezone: true }).notNull(),
    request_count: integer('request_count').notNull(),
    expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
    uniqueIndex('rate_limit_counters_scope_window_idx').on(table.scope, table.key_hash, table.window_start),
    index('rate_limit_counters_expires_idx').on(table.expires_at),
    check('rate_limit_counters_scope_check', sql`${table.scope} IN ('login', 'proposal_link', 'signature')`),
    check('rate_limit_counters_hash_check', sql`${table.key_hash} ~ '^[a-f0-9]{64}$'`),
    check('rate_limit_counters_count_check', sql`${table.request_count} > 0`),
    pgPolicy('rate_limit_counters_key_read', { for: 'select', to: appRole, using: ownScope }),
    pgPolicy('rate_limit_counters_key_insert', { for: 'insert', to: appRole, withCheck: ownScope }),
    pgPolicy('rate_limit_counters_key_update', { for: 'update', to: appRole, using: ownScope, withCheck: ownScope }),
    pgPolicy('rate_limit_counters_expired_delete', {
        for: 'delete', to: appRole, using: sql`${ownScope} AND expires_at <= statement_timestamp()`,
    }),
]);
