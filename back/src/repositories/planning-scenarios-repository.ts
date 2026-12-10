import { and, desc, eq, sql } from 'drizzle-orm';
import { CrmApiError } from '../contracts/api-rpc';
import { planningPremisesSchema, type PlanningScenarioCreate } from '../contracts/planning';
import type { ActorTransaction } from '../db/actor';
import { planningScenarios, type PlanningScenarioRow } from '../db/schema';
import { appendAuditEvent } from './audit-events-repository';

const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const userId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const ownScenarios = and(eq(planningScenarios.organization_id, organizationId), eq(planningScenarios.owner_id, userId));
const whereScenario = (id: string) => and(ownScenarios, eq(planningScenarios.id, id));
const project = (row: PlanningScenarioRow) => ({
    id: row.id, name: row.name, premises: planningPremisesSchema.parse(row.premises), created_at: row.created_at.toISOString(),
});
export type StoredPlanningScenario = ReturnType<typeof project>;

export async function listPlanningScenarios(tx: ActorTransaction) {
    const rows = await tx.select().from(planningScenarios).where(ownScenarios)
        .orderBy(desc(planningScenarios.created_at), desc(planningScenarios.id));
    return rows.map(project);
}

export async function getPlanningScenario(tx: ActorTransaction, id: string) {
    const [row] = await tx.select().from(planningScenarios).where(whereScenario(id));
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Cenário não encontrado.');
    return project(row);
}

export async function createPlanningScenario(tx: ActorTransaction, input: PlanningScenarioCreate) {
    const result = await tx.execute<{ id: string }>(sql`INSERT INTO ${planningScenarios} (name, premises)
        VALUES (${input.name}, ${JSON.stringify(input.premises)}::jsonb) RETURNING id`);
    const id = result.rows[0]?.id;
    if (!id) throw new CrmApiError('CRM_FORBIDDEN');
    const created = await getPlanningScenario(tx, id);
    await appendAuditEvent(tx, { action: 'planning_scenario.created', entity: 'planning_scenarios', entity_id: id,
        before: null, after: created });
    return created;
}

export async function deletePlanningScenario(tx: ActorTransaction, id: string) {
    const [row] = await tx.delete(planningScenarios).where(whereScenario(id)).returning();
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Cenário não encontrado.');
    await appendAuditEvent(tx, { action: 'planning_scenario.deleted', entity: 'planning_scenarios', entity_id: id,
        before: project(row), after: null });
    return { id };
}

/** Serializes applications in the Organization until the transaction ends. */
export async function lockGoalDistribution(tx: ActorTransaction) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('goal-distribution:' || ${organizationId}::text, 0))`);
}
