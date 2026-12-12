import { eq, sql } from 'drizzle-orm';
import { alertThresholdSchema, type AlertThresholds } from '../contracts/alert-thresholds';
import { CrmApiError } from '../contracts/api-rpc';
import { ORGANIZATION_LOGO_CONTENT_TYPES, organizationSchema, type Organization, type OrganizationSettingsInput } from '../contracts/organization';
import type { ActorTransaction } from '../db/actor';
import { organizations, storedFiles, type Organization as OrganizationRow } from '../db/schema';
import { appendAuditEvent } from './audit-events-repository';

const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;

function serializeOrganization(row: OrganizationRow): Organization {
    const { slug, created_at, ...fields } = row;
    void slug;
    void created_at;
    return organizationSchema.parse({ ...fields, updated_at: row.updated_at.toISOString() });
}

export async function findOrganization(tx: ActorTransaction): Promise<Organization> {
    const [row] = await tx.select().from(organizations).where(eq(organizations.id, currentOrganizationId));
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Organização não encontrada.');
    return serializeOrganization(row);
}

/** FR-43 (D2): only the Admin reaches this, through createOrganizationSettingsService, which checks the role first. */
export async function setSaleCancellationEnabled(tx: ActorTransaction, enabled: boolean): Promise<Organization> {
    const [previous] = await tx.select().from(organizations).where(eq(organizations.id, currentOrganizationId)).for('update');
    if (!previous) throw new CrmApiError('CRM_NOT_FOUND', 'Organização não encontrada.');
    const [updated] = await tx.update(organizations).set({ allow_sale_cancellation: enabled, updated_at: new Date() })
        .where(eq(organizations.id, currentOrganizationId)).returning();
    if (!updated) throw new CrmApiError('CRM_FORBIDDEN');
    const result = serializeOrganization(updated);
    await appendAuditEvent(tx, {
        action: 'organization.sale_cancellation_changed', entity: 'organizations', entity_id: updated.id,
        before: { allow_sale_cancellation: previous.allow_sale_cancellation }, after: { allow_sale_cancellation: enabled },
    });
    return result;
}

export async function findAlertThresholds(tx: ActorTransaction): Promise<AlertThresholds> {
    const [thresholds] = await tx.select({
        order_invoice_alert_days: organizations.order_invoice_alert_days,
        order_invoice_high_alert_days: organizations.order_invoice_high_alert_days,
        order_delivery_alert_days: organizations.order_delivery_alert_days,
        order_inactivity_alert_days: organizations.order_inactivity_alert_days,
        opportunity_stagnation_days: organizations.opportunity_stagnation_days,
    }).from(organizations).where(eq(organizations.id, currentOrganizationId));
    if (!thresholds) throw new CrmApiError('CRM_NOT_FOUND', 'Organização não encontrada.');
    return thresholds;
}

export async function updateOrganization(tx: ActorTransaction, input: OrganizationSettingsInput): Promise<Organization> {
    const [previous] = await tx.select().from(organizations).where(eq(organizations.id, currentOrganizationId)).for('update');
    if (!previous) throw new CrmApiError('CRM_NOT_FOUND', 'Organização não encontrada.');
    if (previous.revision !== input.revision) throw new CrmApiError('CRM_CONFLICT');
    const thresholds = alertThresholdSchema.safeParse({
        order_invoice_alert_days: input.order_invoice_alert_days ?? previous.order_invoice_alert_days,
        order_invoice_high_alert_days: input.order_invoice_high_alert_days ?? previous.order_invoice_high_alert_days,
        order_delivery_alert_days: input.order_delivery_alert_days ?? previous.order_delivery_alert_days,
        order_inactivity_alert_days: input.order_inactivity_alert_days ?? previous.order_inactivity_alert_days,
        opportunity_stagnation_days: input.opportunity_stagnation_days ?? previous.opportunity_stagnation_days,
    });
    if (!thresholds.success) throw new CrmApiError('CRM_VALIDATION', thresholds.error.issues[0]?.message);
    if (input.logo_file_id) {
        const [file] = await tx.select().from(storedFiles).where(eq(storedFiles.id, input.logo_file_id)).for('share');
        if (!file || file.organization_id !== previous.id || file.entity_type !== 'organization'
            || file.entity_id !== previous.id || file.category !== 'logo' || file.status !== 'active'
            || !ORGANIZATION_LOGO_CONTENT_TYPES.some((type) => type === file.content_type)) {
            throw new CrmApiError('CRM_VALIDATION', 'Selecione um logo confirmado desta Organização.');
        }
    }
    const [updated] = await tx.update(organizations).set({ ...input, ...thresholds.data, revision: input.revision + 1, updated_at: new Date() })
        .where(eq(organizations.id, currentOrganizationId)).returning();
    if (!updated) throw new CrmApiError('CRM_FORBIDDEN');
    const result = serializeOrganization(updated);
    await appendAuditEvent(tx, {
        action: 'organization.updated', entity: 'organizations', entity_id: updated.id,
        before: serializeOrganization(previous), after: result,
    });
    return result;
}
