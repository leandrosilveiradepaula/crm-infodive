import { CrmApiError } from '../contracts/api-rpc';
import type { Permission } from '../contracts/auth';
import { createSellerGoalArgsSchema, deleteSellerGoalArgsSchema, getSellerGoalsSummaryArgsSchema,
    listGoalSellersArgsSchema, listSellerGoalsArgsSchema, updateSellerGoalArgsSchema,
    type SellerGoalsSummary, type SellerGoalWithProgress } from '../contracts/seller-goals';
import { withActor, type Actor } from '../db/actor';
import { calculateSellerGoalProgress, findAnnualQuarterMismatches, totalGoalsByPeriod } from '../domain/seller-goals';
import { hasDatabaseErrorCode } from '../lib/database-error';
import { requireActorPermission } from '../lib/server-authorization';
import { listItemsByDeal } from '../repositories/opportunity-items-repository';
import * as repository from '../repositories/seller-goals-repository';

export function createSellerGoalsService(deps: { runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    function authorize(actor: Actor, permission: Permission, ownerId = actor.userId) {
        requireActorPermission(actor, permission, { organizationId: actor.organizationId, ownerId, hasLinks: false });
    }
    return {
        async list(actor: Actor, ...args: unknown[]): Promise<SellerGoalWithProgress[]> {
            authorize(actor, 'goals:read');
            const parsed = listSellerGoalsArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            authorize(actor, 'goals:read', parsed.data[0].seller_id ?? actor.userId);
            return runWithActor(actor, async tx => {
                const goals = await repository.listSellerGoals(tx, actor, parsed.data[0]);
                const sales = await repository.listGoalSales(tx, goals);
                const items = await listItemsByDeal(tx, sales.map(sale => sale.id));
                return calculateSellerGoalProgress(goals, sales.map(sale => ({ ...sale, items: items.get(sale.id) ?? [] })));
            });
        },
        async summary(actor: Actor, ...args: unknown[]): Promise<SellerGoalsSummary> {
            authorize(actor, 'goals:read');
            const parsed = getSellerGoalsSummaryArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const goals = await runWithActor(actor, (tx) => repository.listSellerGoals(tx, actor, parsed.data[0]));
            return { totals: totalGoalsByPeriod(goals), annual_mismatches: findAnnualQuarterMismatches(goals) };
        },
        async sellers(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'goals:create');
            if (!listGoalSellersArgsSchema.safeParse(args).success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, repository.listGoalSellers);
        },
        async create(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'goals:create');
            const parsed = createSellerGoalArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            try { return await runWithActor(actor, (tx) => repository.createSellerGoal(tx, parsed.data[0])); }
            catch (error) {
                if (hasDatabaseErrorCode(error, '23505')) throw new CrmApiError('CRM_CONFLICT', 'Já existe uma meta para este Vendedor, período e moeda.');
                throw error;
            }
        },
        async update(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'goals:edit');
            const parsed = updateSellerGoalArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.updateSellerGoal(tx, ...parsed.data));
        },
        async delete(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'goals:delete');
            const parsed = deleteSellerGoalArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.deleteSellerGoal(tx, ...parsed.data));
        },
    };
}
