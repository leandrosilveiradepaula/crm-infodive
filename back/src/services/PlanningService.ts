import { CrmApiError } from '../contracts/api-rpc';
import type { Permission } from '../contracts/auth';
import { applyPlanningScenarioArgsSchema, calculatePlanningArgsSchema, createPlanningScenarioArgsSchema,
    deletePlanningScenarioArgsSchema, listPlanningScenariosArgsSchema, previewPlanningDistributionArgsSchema,
    type PlanningApply, type PlanningApplyResult, type PlanningCalculation, type PlanningDistribution,
    type PlanningScenario } from '../contracts/planning';
import { goalAmountSchema } from '../contracts/seller-goals';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { areQuarterlyPercentagesValid, areWeightsValid, compareScenario, diffGoals, distributeGoals, plannedGoals,
    projectScenario, splitEqually, type SellerWeight } from '../domain/planning';
import { hasDatabaseErrorCode } from '../lib/database-error';
import { requireActorPermission } from '../lib/server-authorization';
import { appendAuditEvent } from '../repositories/audit-events-repository';
import * as repository from '../repositories/planning-scenarios-repository';
import { createSellerGoal, listGoalSellers, listSellerGoals, lockYearGoals, updateSellerGoal } from '../repositories/seller-goals-repository';

const CURRENCY = 'BRL';
const invalid = (message: string) => new CrmApiError('CRM_VALIDATION', message);

const withTotals = (scenario: repository.StoredPlanningScenario): PlanningScenario => {
    const metrics = projectScenario(scenario.premises);
    return { ...scenario, total_headcount: metrics.total_headcount,
        monthly_revenue_goal_cents: metrics.monthly_revenue_goal_cents };
};

/** Reads the Scenario and distributes its goal over the active Sellers with the given (or equal) weights. */
async function distribution(tx: ActorTransaction, scenarioId: string, weights: SellerWeight[] | null) {
    const scenario = await repository.getPlanningScenario(tx, scenarioId);
    const goalCents = projectScenario(scenario.premises).monthly_revenue_goal_cents;
    if (goalCents <= 0) throw invalid('O Cenário não tem uma meta de faturamento maior que zero.');
    if (!areQuarterlyPercentagesValid(scenario.premises.quarterly_percentages)) {
        throw invalid('A soma dos trimestres do Cenário deve ser 100%.');
    }
    if (!goalAmountSchema.safeParse(goalCents * 12).success) throw invalid('A meta do Cenário é alta demais.');
    const sellers = await listGoalSellers(tx);
    if (sellers.length === 0) throw invalid('Não há Vendedor ativo para receber Metas.');
    const sellerIds = sellers.map((seller) => seller.id);
    const names = new Map(sellers.map((seller) => [seller.id, seller.name]));
    const chosen = weights ?? splitEqually(sellerIds);
    // The screen must cover exactly the active Sellers; a stale list would silently skip someone.
    if (chosen.length !== sellerIds.length || new Set(chosen.map((item) => item.seller_id)).size !== chosen.length
        || chosen.some((item) => !names.has(item.seller_id))) {
        throw invalid('A lista de Vendedores mudou. Reabra a distribuição.');
    }
    return {
        scenario, goalCents, names,
        weightsValid: areWeightsValid(chosen, sellerIds),
        totalWeight: chosen.reduce((total, item) => total + Math.round(item.weight * 100), 0) / 100,
        shares: distributeGoals(goalCents, scenario.premises.quarterly_percentages, chosen),
    };
}

export function createPlanningService(deps: { runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    function authorize(actor: Actor, permission: Permission) {
        requireActorPermission(actor, permission, { organizationId: actor.organizationId, hasLinks: false });
    }
    return {
        async list(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'planning:read');
            if (!listPlanningScenariosArgsSchema.safeParse(args).success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, async (tx) => (await repository.listPlanningScenarios(tx)).map(withTotals));
        },
        /** Projections for the premises on screen, optionally beside a saved Scenario. */
        async calculate(actor: Actor, ...args: unknown[]): Promise<PlanningCalculation> {
            authorize(actor, 'planning:read');
            const parsed = calculatePlanningArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const [premises, compareId] = parsed.data;
            const comparison = compareId
                ? await runWithActor(actor, async (tx) => compareScenario(await repository.getPlanningScenario(tx, compareId)))
                : null;
            return { metrics: projectScenario(premises), comparison };
        },
        async create(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'planning:create');
            const parsed = createPlanningScenarioArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, async (tx) => withTotals(await repository.createPlanningScenario(tx, parsed.data[0])));
        },
        async delete(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'planning:delete');
            const parsed = deletePlanningScenarioArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.deletePlanningScenario(tx, parsed.data[0]));
        },
        async preview(actor: Actor, ...args: unknown[]): Promise<PlanningDistribution> {
            authorize(actor, 'planning:read');
            const parsed = previewPlanningDistributionArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const { scenario_id, year, weights } = parsed.data[0];
            return runWithActor(actor, async (tx) => {
                const result = await distribution(tx, scenario_id, weights);
                const stored = await listSellerGoals(tx, actor, { year, currency: CURRENCY });
                const { update } = diffGoals(plannedGoals(result.shares), stored);
                return {
                    monthly_revenue_goal_cents: result.goalCents,
                    total_weight_percent: result.totalWeight,
                    weights_valid: result.weightsValid,
                    overwritten_goal_count: update.length,
                    sellers: result.shares.map((share) => ({ ...share, name: result.names.get(share.seller_id)! })),
                };
            });
        },
        /**
         * Writes the Scenario's goals in the caller's transaction, which carries the Idempotency-Key.
         * Applying again what is already stored writes nothing, even with another key.
         */
        async apply(actor: Actor, tx: ActorTransaction, input: PlanningApply): Promise<PlanningApplyResult> {
            authorize(actor, 'planning:edit');
            authorize(actor, 'goals:manage');
            const parsed = applyPlanningScenarioArgsSchema.safeParse([input]);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const { scenario_id, year, weights } = parsed.data[0];
            await repository.lockGoalDistribution(tx);
            const result = await distribution(tx, scenario_id, weights);
            if (!result.weightsValid) throw invalid('A soma dos pesos deve ser 100%.');
            const { create, update } = diffGoals(plannedGoals(result.shares), await lockYearGoals(tx, year, CURRENCY));
            try {
                for (const goal of create) await createSellerGoal(tx, { ...goal, year, currency: CURRENCY });
                for (const { previous, target_cents } of update) {
                    await updateSellerGoal(tx, previous.id, { target_cents, revision: previous.revision });
                }
            } catch (error) {
                if (hasDatabaseErrorCode(error, '23505')) {
                    throw new CrmApiError('CRM_CONFLICT', 'As Metas mudaram durante a aplicação. Tente novamente.');
                }
                throw error;
            }
            const summary = { seller_count: result.shares.length, created_count: create.length, updated_count: update.length };
            if (create.length || update.length) {
                await appendAuditEvent(tx, { action: 'planning_scenario.applied', entity: 'planning_scenarios',
                    entity_id: scenario_id, before: null, after: { year, currency: CURRENCY, weights, ...summary } });
            }
            return summary;
        },
    };
}
