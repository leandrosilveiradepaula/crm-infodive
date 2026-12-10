import { and, desc, eq, sql } from 'drizzle-orm';
import { CrmApiError } from '../contracts/api-rpc';
import { campaignSchema, type Campaign, type CampaignCreate, type CampaignUpdate } from '../contracts/campaign';
import type { ActorTransaction } from '../db/actor';
import { campaigns, type CampaignRow } from '../db/schema';
import { appendAuditEvent } from './audit-events-repository';
import { centsToNumeric, numericToCents } from './money';

const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const whereCampaign = (id: string) => and(eq(campaigns.id, id), eq(campaigns.organization_id, organizationId));
const project = (row: CampaignRow): Campaign => campaignSchema.parse({
    id: row.id, name: row.name, description: row.description, start_date: row.start_date, end_date: row.end_date,
    target_cents: numericToCents(row.target), currency: row.currency, active: row.active, revision: row.revision,
});

export async function listCampaigns(tx: ActorTransaction, filters: { activeOnly: boolean }) {
    const rows = await tx.select().from(campaigns)
        .where(and(eq(campaigns.organization_id, organizationId), filters.activeOnly ? eq(campaigns.active, true) : undefined))
        .orderBy(desc(campaigns.start_date), campaigns.name, campaigns.id);
    return rows.map(project);
}

export async function createCampaign(tx: ActorTransaction, input: CampaignCreate) {
    const result = await tx.execute<CampaignRow>(sql`INSERT INTO ${campaigns}
        (name, description, start_date, end_date, target, currency, active)
        VALUES (${input.name}, ${input.description}, ${input.start_date}::date, ${input.end_date}::date,
            ${centsToNumeric(input.target_cents)}::numeric, ${input.currency}, ${input.active})
        RETURNING id, name, description, start_date::text, end_date::text, target, currency, active, revision`);
    const row = result.rows[0];
    if (!row) throw new CrmApiError('CRM_FORBIDDEN');
    const after = project(row);
    await appendAuditEvent(tx, { action: 'campaign.created', entity: 'campaigns', entity_id: row.id, before: null, after });
    return after;
}

async function lockCampaign(tx: ActorTransaction, id: string, revision: number) {
    const [row] = await tx.select().from(campaigns).where(whereCampaign(id)).for('update');
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Campanha não encontrada.');
    if (row.revision !== revision) throw new CrmApiError('CRM_CONFLICT');
    return row;
}

export async function updateCampaign(tx: ActorTransaction, id: string, input: CampaignUpdate) {
    const previous = await lockCampaign(tx, id, input.revision);
    const [row] = await tx.update(campaigns).set({
        name: input.name, description: input.description, start_date: input.start_date, end_date: input.end_date,
        target: centsToNumeric(input.target_cents), currency: input.currency, active: input.active,
        revision: input.revision + 1, updated_at: new Date(),
    }).where(whereCampaign(id)).returning();
    if (!row) throw new CrmApiError('CRM_FORBIDDEN');
    const after = project(row);
    await appendAuditEvent(tx, { action: 'campaign.updated', entity: 'campaigns', entity_id: id, before: project(previous), after });
    return after;
}

export async function deleteCampaign(tx: ActorTransaction, id: string, revision: number) {
    const previous = await lockCampaign(tx, id, revision);
    const [row] = await tx.delete(campaigns).where(whereCampaign(id)).returning();
    if (!row) throw new CrmApiError('CRM_FORBIDDEN');
    await appendAuditEvent(tx, { action: 'campaign.deleted', entity: 'campaigns', entity_id: id,
        before: project(previous), after: null });
    return { id };
}
