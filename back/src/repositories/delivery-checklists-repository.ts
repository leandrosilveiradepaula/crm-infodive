import { and, eq, sql } from 'drizzle-orm';
import { EMPTY_DELIVERY_CHECKLIST, type DeliveryChecklist, type UpdateDeliveryInput } from '../contracts/handover';
import type { ActorTransaction } from '../db/actor';
import { deliveryChecklists, profiles, type DeliveryChecklistRow } from '../db/schema';
import { appendAuditEvent } from './audit-events-repository';

const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const forOrder = (orderId: string) => and(eq(deliveryChecklists.organization_id, organizationId),
    eq(deliveryChecklists.sales_order_id, orderId));

export async function findDeliveryChecklist(tx: ActorTransaction, orderId: string, lock = false) {
    const query = tx.select().from(deliveryChecklists).where(forOrder(orderId));
    const [row] = await (lock ? query.for('update') : query);
    return row;
}

export function listDeliveryAssignees(tx: ActorTransaction) {
    return tx.select({ id: profiles.id, name: profiles.name }).from(profiles)
        .where(and(eq(profiles.organization_id, organizationId), eq(profiles.status, 'active')))
        .orderBy(profiles.name, profiles.id);
}

export function presentDeliveryChecklist(row: DeliveryChecklistRow, name: string): DeliveryChecklist {
    return {
        id: row.id, responsible_id: row.responsible_id, responsible_name: name, status: row.status,
        checklist: row.checklist, revision: row.revision, acceptance_term_file_id: row.acceptance_term_file_id,
    };
}

const auditSnapshot = (row: DeliveryChecklistRow) => ({
    responsible_id: row.responsible_id, status: row.status, checklist: row.checklist,
    revision: row.revision, acceptance_term_file_id: row.acceptance_term_file_id,
});

export async function insertDeliveryChecklist(tx: ActorTransaction, orderId: string, responsibleId: string) {
    const { rows: [row] } = await tx.execute<DeliveryChecklistRow>(sql`
        INSERT INTO ${deliveryChecklists} (sales_order_id, responsible_id, checklist)
        VALUES (${orderId}, ${responsibleId}, ${JSON.stringify(EMPTY_DELIVERY_CHECKLIST)}::jsonb)
        ON CONFLICT (sales_order_id) DO NOTHING
        RETURNING *
    `);
    if (row) await appendAuditEvent(tx, {
        action: 'delivery.checklist_created', entity: 'delivery_checklists', entity_id: row.id,
        before: null, after: auditSnapshot(row),
    });
    return row;
}

async function reviseDeliveryChecklist(tx: ActorTransaction, previous: DeliveryChecklistRow,
    changes: Partial<typeof deliveryChecklists.$inferInsert>, now: Date, action: string) {
    const [row] = await tx.update(deliveryChecklists).set({ ...changes, revision: previous.revision + 1, updated_at: now })
        .where(and(forOrder(previous.sales_order_id), eq(deliveryChecklists.status, previous.status),
            eq(deliveryChecklists.revision, previous.revision))).returning();
    if (row) await appendAuditEvent(tx, {
        action, entity: 'delivery_checklists', entity_id: row.id,
        before: auditSnapshot(previous), after: auditSnapshot(row),
    });
    return row;
}

export function updateDeliveryChecklist(tx: ActorTransaction, previous: DeliveryChecklistRow, input: UpdateDeliveryInput,
    status: DeliveryChecklistRow['status'], now: Date) {
    return reviseDeliveryChecklist(tx, previous, {
        responsible_id: input.responsible_id, checklist: input.checklist, status,
        completed_at: status === 'completed' ? previous.completed_at ?? now : null,
    }, now, input.responsible_id === previous.responsible_id ? 'delivery.checklist_updated' : 'delivery.responsible_changed');
}

export function linkAcceptanceTerm(tx: ActorTransaction, previous: DeliveryChecklistRow, fileId: string, now: Date) {
    return reviseDeliveryChecklist(tx, previous, { acceptance_term_file_id: fileId }, now, 'delivery.acceptance_term_issued');
}
