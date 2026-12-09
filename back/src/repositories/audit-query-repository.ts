import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { ParsedAuditQuery, AuditQueryResult, AuditFilterOptions } from '../contracts/audit-query';
import type { ActorTransaction } from '../db/actor';
import { auditEvents, profiles } from '../db/schema';

const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;

export async function queryAuditEvents(tx: ActorTransaction, input: ParsedAuditQuery): Promise<AuditQueryResult> {
    const conditions = [eq(auditEvents.organization_id, organizationId)];
    if (input.from) conditions.push(sql`${auditEvents.occurred_at} >= ${input.from}::timestamptz`);
    if (input.to) conditions.push(sql`${auditEvents.occurred_at} <= ${input.to}::timestamptz`);
    if (input.actorId) conditions.push(eq(auditEvents.actor_id, input.actorId));
    if (input.action) conditions.push(eq(auditEvents.action, input.action));
    if (input.cursor) conditions.push(sql`(${auditEvents.occurred_at}, ${auditEvents.id}) <
        (${input.cursor.occurredAt}::timestamptz, ${input.cursor.id}::uuid)`);

    const rows = await tx.select({
        id: auditEvents.id,
        actorId: auditEvents.actor_id,
        actorName: profiles.name,
        // Keep PostgreSQL microseconds: a JS Date would truncate the pagination boundary.
        occurredAt: sql<string>`to_char(${auditEvents.occurred_at} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        action: auditEvents.action,
        entity: auditEvents.entity,
        entityId: auditEvents.entity_id,
    }).from(auditEvents).innerJoin(profiles, and(eq(profiles.id, auditEvents.actor_id),
        eq(profiles.organization_id, auditEvents.organization_id)))
        .where(and(...conditions)).orderBy(desc(auditEvents.occurred_at), desc(auditEvents.id)).limit(input.pageSize + 1);

    const events = rows.slice(0, input.pageSize);
    const last = events.at(-1);
    return { events, nextCursor: rows.length > input.pageSize && last ? { id: last.id, occurredAt: last.occurredAt } : null };
}

export async function queryAuditFilterOptions(tx: ActorTransaction): Promise<AuditFilterOptions> {
    const people = await tx.select({ id: profiles.id, name: profiles.name }).from(profiles)
        .where(eq(profiles.organization_id, organizationId)).orderBy(asc(profiles.name), asc(profiles.id));
    const actions = await tx.selectDistinct({ action: auditEvents.action }).from(auditEvents)
        .where(eq(auditEvents.organization_id, organizationId)).orderBy(asc(auditEvents.action));
    return { people, actions: actions.map((row) => row.action) };
}
