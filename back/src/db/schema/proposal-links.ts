import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, integer, pgPolicy, pgRole, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { auditEvents } from './audit-events';
import { opportunities } from './opportunities';
import { profiles } from './profiles';
import { proposals, proposalVersions } from './proposals';
import { rateLimitCounters } from './rate-limit-counters';
import { storedFiles } from './stored-files';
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
    // Not granted to the application: every link lives 30 days (P9).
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

/* Policies of the public link functions (AD-12). The tables force RLS, so their
 * owner needs a policy to be reached from SECURITY DEFINER code. Each one only
 * matches while `app.public_link_hash`, set by the function for its transaction,
 * points at the link, and only reaches the rows of that link. */
const owner = pgRole('crm_migrator').existing();
const linkHash = sql`NULLIF(current_setting('app.public_link_hash', true), '')`;
const linkedProposal = sql`EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = ${linkHash}
    AND link.proposal_id = proposals.id AND link.organization_id = proposals.organization_id)`;

export const publicLinkReadsLink = pgPolicy('proposal_links_public_read', {
    for: 'select', to: owner, using: sql`token_hash = ${linkHash}`,
}).link(proposalLinks);

export const publicLinkReadsProposal = pgPolicy('proposals_public_read', {
    for: 'select', to: owner, using: linkedProposal,
}).link(proposals);

/** The only change the link makes: a released Proposal becomes viewed. */
export const publicLinkMarksViewed = pgPolicy('proposals_public_viewed', {
    for: 'update', to: owner, using: sql`status = 'sent' AND ${linkedProposal}`, withCheck: sql`status = 'viewed' AND ${linkedProposal}`,
}).link(proposals);

export const publicLinkReadsVersion = pgPolicy('proposal_versions_public_read', {
    for: 'select', to: owner, using: sql`EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = ${linkHash}
        AND link.proposal_id = proposal_versions.proposal_id AND link.version = proposal_versions.version
        AND link.organization_id = proposal_versions.organization_id)`,
}).link(proposalVersions);

export const publicLinkReadsOpportunity = pgPolicy('deals_public_read', {
    for: 'select', to: owner, using: sql`EXISTS (SELECT 1 FROM public.proposals proposal
        JOIN public.proposal_links link ON link.proposal_id = proposal.id AND link.organization_id = proposal.organization_id
        WHERE link.token_hash = ${linkHash} AND proposal.deal_id = deals.id AND proposal.organization_id = deals.organization_id)`,
}).link(opportunities);

/** Only the Organization logo frozen into the linked version. */
export const publicLinkReadsLogo = pgPolicy('stored_files_public_logo_read', {
    for: 'select', to: owner, using: sql`entity_type = 'organization' AND status = 'active' AND EXISTS (
        SELECT 1 FROM public.proposal_versions version
        JOIN public.proposal_links link ON link.proposal_id = version.proposal_id AND link.version = version.version
        WHERE link.token_hash = ${linkHash} AND version.organization_id = stored_files.organization_id
          AND version.brand ->> 'logo_file_id' = stored_files.id::text)`,
}).link(storedFiles);

export const publicLinkAuditsView = pgPolicy('audit_events_public_link_insert', {
    for: 'insert', to: owner, withCheck: sql`action = 'proposal.viewed' AND entity = 'proposals' AND EXISTS (
        SELECT 1 FROM public.proposal_links link WHERE link.token_hash = ${linkHash} AND link.proposal_id = audit_events.entity_id
          AND link.organization_id = audit_events.organization_id AND link.created_by = audit_events.actor_id)`,
}).link(auditEvents);

// Accesses and signature attempts are counted apart (NFR-3).
const ownCounter = sql`scope IN ('proposal_link','signature') AND key_hash = ${linkHash}`;

export const publicLinkReadsCounter = pgPolicy('rate_limit_counters_public_link_read', {
    for: 'select', to: owner, using: ownCounter,
}).link(rateLimitCounters);

export const publicLinkCreatesCounter = pgPolicy('rate_limit_counters_public_link_insert', {
    for: 'insert', to: owner, withCheck: ownCounter,
}).link(rateLimitCounters);

export const publicLinkIncrementsCounter = pgPolicy('rate_limit_counters_public_link_update', {
    for: 'update', to: owner, using: ownCounter, withCheck: ownCounter,
}).link(rateLimitCounters);
