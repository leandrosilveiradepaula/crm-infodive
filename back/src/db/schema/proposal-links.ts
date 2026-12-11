import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, integer, pgPolicy, pgRole, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { profiles } from './profiles';
import { proposals } from './proposals';
import { organizations } from './organizations';

const app = pgRole('crm_app').existing();
const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const actor = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;

export const proposalLinks = pgTable('proposal_links', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    proposal_id: uuid('proposal_id').notNull(),
    version: integer('version').notNull(),
    token_hash: text('token_hash').notNull(),
    delivery_forecast: date('delivery_forecast'),
    // Historical: no code creates links since 13.1 (Link público retirado).
    expires_at: timestamp('expires_at', { withTimezone: true }).notNull().default(sql`now() + interval '30 days'`),
    created_by: uuid('created_by').notNull().default(actor).references(() => profiles.id, { onDelete: 'restrict' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => {
    const tenant = sql`${table.organization_id} = ${org}`;
    return [
        foreignKey({ name: 'proposal_links_proposal_fk', columns: [table.organization_id, table.proposal_id],
            foreignColumns: [proposals.organization_id, proposals.id] }).onDelete('cascade'),
        unique('proposal_links_token_hash_unique').on(table.token_hash),
        index('proposal_links_org_proposal_idx').on(table.organization_id, table.proposal_id),
        check('proposal_links_hash_check', sql`${table.token_hash} ~ '^[a-f0-9]{64}$'`),
        // The proposals subquery runs under its own policies, which already limit a Seller to their Opportunities.
        pgPolicy('proposal_links_read', { for: 'select', to: app, using: sql`${tenant} AND EXISTS (
            SELECT 1 FROM public.proposals proposal WHERE proposal.id = ${table.proposal_id} AND proposal.organization_id = ${org})` }),
        pgPolicy('proposal_links_insert', { for: 'insert', to: app, withCheck: sql`${tenant} AND ${table.created_by} = ${actor}
            AND EXISTS (SELECT 1 FROM public.profiles profile WHERE profile.id = ${actor}
                AND profile.organization_id = ${org} AND profile.status = 'active' AND profile.role IN ('admin','vendedor'))
            AND EXISTS (SELECT 1 FROM public.proposals proposal WHERE proposal.id = ${table.proposal_id}
                AND proposal.organization_id = ${org} AND proposal.current_version = ${table.version}
                AND proposal.status IN ('sent','viewed','signed'))` }),
    ];
});
