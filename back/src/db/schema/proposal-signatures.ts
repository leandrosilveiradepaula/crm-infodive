import { sql } from 'drizzle-orm';
import { check, customType, foreignKey, integer, pgPolicy, pgRole, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { SignatureImageType, SignatureMethod } from '../../contracts/proposal-signature';
import { auditEvents } from './audit-events';
import { organizations } from './organizations';
import { proposals } from './proposals';

const app = pgRole('crm_app').existing();
const owner = pgRole('crm_migrator').existing();
const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const linkHash = sql`NULLIF(current_setting('app.public_link_hash', true), '')`;
const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/** One signature per Proposal, written only by `sign_proposal_link`. */
export const proposalSignatures = pgTable('proposal_signatures', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'restrict' }),
    proposal_id: uuid('proposal_id').notNull(),
    version: integer('version').notNull(),
    signer_name: text('signer_name').notNull(),
    signer_email: text('signer_email').notNull(),
    signer_company: text('signer_company'),
    signer_title: text('signer_title'),
    /** Only from a trusted proxy; empty elsewhere. */
    signer_ip: text('signer_ip'),
    user_agent: text('user_agent').notNull(),
    signature_type: text('signature_type').$type<SignatureMethod>().notNull(),
    signature_image: bytea('signature_image').notNull(),
    signature_content_type: text('signature_content_type').$type<SignatureImageType>().notNull(),
    /** SHA-256 of the signed version, computed by the database. */
    document_hash: text('document_hash').notNull(),
    signed_at: timestamp('signed_at', { withTimezone: true }).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
    foreignKey({ name: 'proposal_signatures_proposal_fk', columns: [table.organization_id, table.proposal_id],
        foreignColumns: [proposals.organization_id, proposals.id] }).onDelete('restrict'),
    unique('proposal_signatures_proposal_unique').on(table.proposal_id),
    check('proposal_signatures_signer_check', sql`length(btrim(${table.signer_name})) BETWEEN 1 AND 250
        AND length(${table.signer_email}) BETWEEN 3 AND 320
        AND coalesce(length(${table.signer_company}), 0) <= 500 AND coalesce(length(${table.signer_title}), 0) <= 250
        AND coalesce(length(${table.signer_ip}), 0) <= 45 AND length(${table.user_agent}) <= 1000`),
    check('proposal_signatures_type_check', sql`${table.signature_type} IN ('draw','type','upload')`),
    // The first bytes must be those of the declared type.
    check('proposal_signatures_image_check', sql`octet_length(${table.signature_image}) BETWEEN 1 AND 512000 AND CASE ${table.signature_content_type}
        WHEN 'image/png' THEN substring(${table.signature_image} from 1 for 8) = '\\x89504e470d0a1a0a'::bytea
        WHEN 'image/jpeg' THEN substring(${table.signature_image} from 1 for 3) = '\\xffd8ff'::bytea
        WHEN 'image/webp' THEN substring(${table.signature_image} from 1 for 4) = '\\x52494646'::bytea
            AND substring(${table.signature_image} from 9 for 4) = '\\x57454250'::bytea
        ELSE false END`),
    check('proposal_signatures_hash_check', sql`${table.document_hash} ~ '^[a-f0-9]{64}$'`),
    pgPolicy('proposal_signatures_read', { for: 'select', to: app, using: sql`${table.organization_id} = ${org} AND EXISTS (
        SELECT 1 FROM public.proposals proposal WHERE proposal.id = ${table.proposal_id} AND proposal.organization_id = ${org})` }),
]);

/* Policies of `sign_proposal_link`, bound to the link like the ones of the read function. */
const linkedProposal = sql`EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = ${linkHash}
    AND link.proposal_id = proposals.id AND link.organization_id = proposals.organization_id)`;
const linkedSignature = sql`EXISTS (SELECT 1 FROM public.proposal_links link WHERE link.token_hash = ${linkHash}
    AND link.proposal_id = proposal_signatures.proposal_id AND link.version = proposal_signatures.version
    AND link.organization_id = proposal_signatures.organization_id)`;

export const publicLinkReadsSignature = pgPolicy('proposal_signatures_public_read', {
    for: 'select', to: owner, using: linkedSignature,
}).link(proposalSignatures);

export const publicLinkCreatesSignature = pgPolicy('proposal_signatures_public_insert', {
    for: 'insert', to: owner, withCheck: linkedSignature,
}).link(proposalSignatures);

/** Only a released Proposal whose Seller allowed the signature. */
export const publicLinkSignsProposal = pgPolicy('proposals_public_signed', {
    for: 'update', to: owner, using: sql`status IN ('sent','viewed') AND allow_signature AND ${linkedProposal}`,
    withCheck: sql`status = 'signed' AND signed_source = 'public_link' AND accepted_by IS NULL AND ${linkedProposal}`,
}).link(proposals);

export const publicLinkAuditsSignature = pgPolicy('audit_events_public_link_signature_insert', {
    for: 'insert', to: owner, withCheck: sql`action = 'proposal.signed' AND entity = 'proposals' AND EXISTS (
        SELECT 1 FROM public.proposal_links link WHERE link.token_hash = ${linkHash} AND link.proposal_id = audit_events.entity_id
          AND link.organization_id = audit_events.organization_id AND link.created_by = audit_events.actor_id)`,
}).link(auditEvents);
