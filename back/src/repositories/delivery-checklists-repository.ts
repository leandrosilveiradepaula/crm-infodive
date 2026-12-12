import { and, eq, sql } from 'drizzle-orm';
import { DEFAULT_DELIVERY_STEPS, type DeliveryChecklist, type DeliveryStep, type SaveDeliveryTemplateInput, type UpdateDeliveryInput } from '../contracts/handover';
import type { ActorTransaction } from '../db/actor';
import { deliveryChecklists, deliveryChecklistTemplates, products, profiles, salesOrderItems, type DeliveryChecklistRow } from '../db/schema';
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
        checklist: row.checklist, steps: row.steps ?? DEFAULT_DELIVERY_STEPS, revision: row.revision, acceptance_term_file_id: row.acceptance_term_file_id,
    };
}

const auditSnapshot = (row: DeliveryChecklistRow) => ({
    responsible_id: row.responsible_id, status: row.status, checklist: row.checklist, steps: row.steps,
    revision: row.revision, acceptance_term_file_id: row.acceptance_term_file_id,
});

export async function insertDeliveryChecklist(tx: ActorTransaction, orderId: string, responsibleId: string, steps: DeliveryStep[]) {
    const checklist = Object.fromEntries(steps.map(step => [step.key, false]));
    const { rows: [row] } = await tx.execute<DeliveryChecklistRow>(sql`
        INSERT INTO ${deliveryChecklists} (sales_order_id, responsible_id, checklist, steps)
        VALUES (${orderId}, ${responsibleId}, ${JSON.stringify(checklist)}::jsonb, ${JSON.stringify(steps)}::jsonb)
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

export async function listOrderItemCategories(tx: ActorTransaction, orderId: string) {
    // The category of the catalog Product, else the one chosen for the Item (Story 13.4).
    const rows = await tx.select({ category: sql<string | null>`COALESCE(${products.category}, ${salesOrderItems.category})` }).from(salesOrderItems)
        .leftJoin(products, and(eq(products.id, salesOrderItems.product_id), eq(products.organization_id, organizationId)))
        .where(and(eq(salesOrderItems.organization_id, organizationId), eq(salesOrderItems.sales_order_id, orderId)));
    return rows.map(row => row.category);
}

export function listDeliveryTemplates(tx: ActorTransaction) {
    return tx.select().from(deliveryChecklistTemplates).where(eq(deliveryChecklistTemplates.organization_id, organizationId));
}

export async function saveDeliveryTemplate(tx: ActorTransaction, input: SaveDeliveryTemplateInput) {
    const scope = and(eq(deliveryChecklistTemplates.organization_id, organizationId),
        eq(deliveryChecklistTemplates.sale_type, input.type), eq(deliveryChecklistTemplates.revision, input.revision));
    const [previous] = input.revision ? await tx.select().from(deliveryChecklistTemplates).where(scope).for('update') : [];
    if (input.revision && !previous) return;

    const [saved] = previous
        ? await tx.update(deliveryChecklistTemplates).set({ labels: input.labels, revision: input.revision + 1 }).where(scope).returning()
        : (await tx.execute<typeof deliveryChecklistTemplates.$inferSelect>(sql`
            INSERT INTO ${deliveryChecklistTemplates} (sale_type, labels)
            VALUES (${input.type}, ${sql.param(input.labels, deliveryChecklistTemplates.labels)})
            ON CONFLICT (organization_id, sale_type) DO NOTHING
            RETURNING *
        `)).rows;
    if (saved) await appendAuditEvent(tx, {
        action: 'delivery.template_saved', entity: 'delivery_checklist_templates', entity_id: saved.organization_id,
        before: previous ? { sale_type: previous.sale_type, labels: previous.labels, revision: previous.revision } : null,
        after: { sale_type: saved.sale_type, labels: saved.labels, revision: saved.revision },
    });
    return saved;
}
