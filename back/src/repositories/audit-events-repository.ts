import { desc, sql } from 'drizzle-orm';
import { auditEventInputSchema, auditEventSchema, type AuditEventInput } from '../contracts/audit-event';
import { CrmApiError } from '../contracts/api-rpc';
import type { ActorTransaction } from '../db/actor';
import { auditEvents } from '../db/schema';

/** Never opens a transaction, returns a client, or accepts actor/tenant IDs. */
export async function appendAuditEvent(tx: ActorTransaction, input: AuditEventInput): Promise<void> {
    const parsed = auditEventInputSchema.safeParse(input);
    if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
    const event = parsed.data;
    // Explicit columns preserve grants: even DEFAULT in a disallowed INSERT
    // column would require that column's privilege with the Drizzle builder.
    await tx.execute(sql`INSERT INTO ${auditEvents} (action, entity, entity_id, "before", "after")
        VALUES (${event.action}, ${event.entity}, ${event.entity_id}::uuid,
            ${event.before === null ? null : JSON.stringify(event.before)}::jsonb,
            ${event.after === null ? null : JSON.stringify(event.after)}::jsonb)`);
}

export async function listAuditEvents(tx: ActorTransaction) {
    const events = await tx.select().from(auditEvents).orderBy(desc(auditEvents.occurred_at), auditEvents.id);
    return events.map((event) => auditEventSchema.parse({
        ...event, occurred_at: event.occurred_at.toISOString(),
        created_at: event.created_at.toISOString(), updated_at: event.updated_at.toISOString(),
    }));
}
