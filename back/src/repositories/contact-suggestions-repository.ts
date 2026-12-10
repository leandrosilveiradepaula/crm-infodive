import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { CrmApiError } from '../contracts/api-rpc';
import type { ContactSuggestion, ContactSuggestionDecision } from '../contracts/contact-suggestion';
import type { ActorTransaction } from '../db/actor';
import { contacts, contactSuggestionBlocks, contactSuggestions } from '../db/schema';
import type { MailSender } from '../domain/contact-suggestion';
import { appendAuditEvent, appendAuditEvents } from './audit-events-repository';

const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const userId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const own = and(eq(contactSuggestions.organization_id, organizationId), eq(contactSuggestions.owner_id, userId));
const isContact = sql`EXISTS (SELECT 1 FROM ${contacts} WHERE ${contacts.organization_id} = ${organizationId}
    AND lower(btrim(${contacts.email})) = ${contactSuggestions.email})`;
const isBlocked = sql`EXISTS (SELECT 1 FROM ${contactSuggestionBlocks} WHERE ${contactSuggestionBlocks.organization_id} = ${organizationId}
    AND ${contactSuggestionBlocks.email} = ${contactSuggestions.email})`;
// Audit snapshots carry only the state: the Admin reads the trail, not other people's senders.
const audit = (id: string, action: string, before: string | null, after: string) => ({
    action: `contact_suggestion.${action}`, entity: 'contact_suggestions', entity_id: id,
    before: before ? { status: before } : null, after: { status: after },
});

/** Own pending suggestions, minus addresses that became a Contact or were decided by someone else. */
export async function listPendingSuggestions(tx: ActorTransaction): Promise<ContactSuggestion[]> {
    const rows = await tx.select().from(contactSuggestions)
        .where(and(own, eq(contactSuggestions.status, 'pending'), sql`NOT ${isContact}`, sql`NOT ${isBlocked}`))
        .orderBy(desc(contactSuggestions.created_at), contactSuggestions.email);
    return rows.map((row) => ({ id: row.id, name: row.name, email: row.email, created_at: row.created_at.toISOString() }));
}

/** Which of these addresses are already a Contact or were already decided in the Organization. */
export async function findKnownAddresses(tx: ActorTransaction, emails: string[]): Promise<Set<string>> {
    if (!emails.length) return new Set();
    const contactEmail = sql<string>`lower(btrim(${contacts.email}))`;
    const registered = await tx.select({ email: contactEmail }).from(contacts)
        .where(and(eq(contacts.organization_id, organizationId), inArray(contactEmail, emails)));
    const blocked = await tx.select({ email: contactSuggestionBlocks.email }).from(contactSuggestionBlocks)
        .where(and(eq(contactSuggestionBlocks.organization_id, organizationId), inArray(contactSuggestionBlocks.email, emails)));
    return new Set([...registered, ...blocked].map((row) => row.email));
}

/** Returns how many were new for this User; the unique index absorbs repeats and concurrent reads. */
export async function insertSuggestions(tx: ActorTransaction, senders: MailSender[]): Promise<number> {
    if (!senders.length) return 0;
    const values = senders.map((sender) => sql`(${sender.name}, ${sender.email})`);
    // Explicit columns preserve the application's column grants.
    const result = await tx.execute<{ id: string }>(sql`INSERT INTO ${contactSuggestions} (name, email)
        VALUES ${sql.join(values, sql`, `)}
        ON CONFLICT (organization_id, owner_id, email) DO NOTHING RETURNING id`);
    await appendAuditEvents(tx, result.rows.map((row) => audit(row.id, 'created', null, 'pending')));
    return result.rows.length;
}

/** Locks the suggestion and then its address, so two Users cannot decide the same sender at once. */
export async function lockPendingSuggestion(tx: ActorTransaction, id: string) {
    const [row] = await tx.select().from(contactSuggestions).where(and(own, eq(contactSuggestions.id, id))).for('update');
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Sugestão não encontrada.');
    if (row.status !== 'pending') throw new CrmApiError('CRM_CONFLICT', 'Esta sugestão já foi decidida. Atualize a lista.');
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(
        'contact-suggestion:' || ${organizationId}::text || ':' || ${row.email}, 0))`);
    return { id: row.id, name: row.name, email: row.email };
}

export async function recordDecision(
    tx: ActorTransaction, suggestion: { id: string; email: string }, decision: ContactSuggestionDecision,
): Promise<void> {
    await tx.update(contactSuggestions).set({ status: decision, updated_at: new Date() })
        .where(and(own, eq(contactSuggestions.id, suggestion.id)));
    await tx.execute(sql`INSERT INTO ${contactSuggestionBlocks} (email) VALUES (${suggestion.email})
        ON CONFLICT (organization_id, email) DO NOTHING`);
    await appendAuditEvent(tx, audit(suggestion.id, decision, 'pending', decision));
}
