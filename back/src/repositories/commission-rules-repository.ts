import { and, eq, sql } from 'drizzle-orm';
import { CrmApiError } from '../contracts/api-rpc';
import { commissionRuleSchema, type CommissionRuleCreate, type CommissionRuleUpdate } from '../contracts/commission-rules';
import type { ActorTransaction } from '../db/actor';
import { commissionRules, profiles, type CommissionRuleRow } from '../db/schema';
import { appendAuditEvent } from './audit-events-repository';

const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const ruleWhere = (id: string) => and(eq(commissionRules.id, id), eq(commissionRules.organization_id, organizationId));
const project = (row: CommissionRuleRow) => commissionRuleSchema.parse({ id: row.id, seller_id: row.seller_id,
    category: row.category, account_classification: row.account_classification, rate_bps: row.rate_bps, revision: row.revision });

export async function listCommissionRules(tx: ActorTransaction, sellerId?: string) {
    const rows = await tx.select().from(commissionRules).where(and(eq(commissionRules.organization_id, organizationId),
        sellerId ? eq(commissionRules.seller_id, sellerId) : undefined))
        .orderBy(commissionRules.seller_id, commissionRules.category, commissionRules.account_classification);
    return rows.map(project);
}

export async function createCommissionRule(tx: ActorTransaction, input: CommissionRuleCreate) {
    const [seller] = await tx.select({ id: profiles.id }).from(profiles).where(and(eq(profiles.id, input.seller_id),
        eq(profiles.organization_id, organizationId), eq(profiles.role, 'vendedor'), eq(profiles.status, 'active'))).for('share');
    if (!seller) throw new CrmApiError('CRM_VALIDATION', 'Selecione um Vendedor ativo desta Organização.');
    // Only editable columns are inserted. IDs, organization and timestamps are DB defaults.
    const result = await tx.execute<CommissionRuleRow>(sql`INSERT INTO ${commissionRules}
        (seller_id, category, account_classification, rate_bps)
        VALUES (${input.seller_id}::uuid, ${input.category}, ${input.account_classification}, ${input.rate_bps}) RETURNING *`);
    const row = result.rows[0];
    if (!row) throw new CrmApiError('CRM_FORBIDDEN');
    const after = project(row);
    await appendAuditEvent(tx, { action: 'commission_rule.created', entity: 'commission_rules', entity_id: row.id, before: null, after });
    return after;
}

async function lockRule(tx: ActorTransaction, id: string, revision: number) {
    const [row] = await tx.select().from(commissionRules).where(ruleWhere(id)).for('update');
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Regra de comissão não encontrada.');
    if (row.revision !== revision) throw new CrmApiError('CRM_CONFLICT');
    return row;
}

export async function updateCommissionRule(tx: ActorTransaction, id: string, input: CommissionRuleUpdate) {
    const previous = await lockRule(tx, id, input.revision);
    const [row] = await tx.update(commissionRules).set({ rate_bps: input.rate_bps, revision: input.revision + 1, updated_at: new Date() })
        .where(ruleWhere(id)).returning();
    if (!row) throw new CrmApiError('CRM_FORBIDDEN');
    const after = project(row);
    await appendAuditEvent(tx, { action: 'commission_rule.updated', entity: 'commission_rules', entity_id: row.id,
        before: project(previous), after });
    return after;
}

export async function deleteCommissionRule(tx: ActorTransaction, id: string, revision: number) {
    const previous = await lockRule(tx, id, revision);
    const [row] = await tx.delete(commissionRules).where(ruleWhere(id)).returning();
    if (!row) throw new CrmApiError('CRM_FORBIDDEN');
    await appendAuditEvent(tx, { action: 'commission_rule.deleted', entity: 'commission_rules', entity_id: row.id,
        before: project(previous), after: null });
    return { id: row.id };
}
