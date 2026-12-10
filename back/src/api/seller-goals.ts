import type { Actor } from '../db/actor';
import { createSellerGoalArgsSchema, deleteSellerGoalArgsSchema, getSellerGoalsSummaryArgsSchema,
    listGoalSellersArgsSchema, listSellerGoalsArgsSchema, updateSellerGoalArgsSchema, type SellerGoalCreate,
    type SellerGoalFilters, type SellerGoalsSummaryFilters, type SellerGoalUpdate } from '../contracts/seller-goals';
import { requireRequestActor } from '../lib/request-actor';
import { createSellerGoalsService } from '../services/SellerGoalsService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createSellerGoalsApi(deps: { requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createSellerGoalsService> } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createSellerGoalsService();
    return createDomainRpcHandler('seller-goals', {
        listGoals: declareRpcOperation({ kind: 'read', schema: listSellerGoalsArgsSchema,
            handler: async (filters: SellerGoalFilters) => service.list(await requestActor(), filters) }),
        getGoalsSummary: declareRpcOperation({ kind: 'read', schema: getSellerGoalsSummaryArgsSchema,
            handler: async (filters: SellerGoalsSummaryFilters) => service.summary(await requestActor(), filters) }),
        listSellers: declareRpcOperation({ kind: 'read', schema: listGoalSellersArgsSchema,
            handler: async () => service.sellers(await requestActor()) }),
        createGoal: declareRpcOperation({ kind: 'write', schema: createSellerGoalArgsSchema,
            handler: async (input: SellerGoalCreate) => service.create(await requestActor(), input) }),
        updateGoal: declareRpcOperation({ kind: 'write', schema: updateSellerGoalArgsSchema,
            handler: async (id: string, input: SellerGoalUpdate) => service.update(await requestActor(), id, input) }),
        deleteGoal: declareRpcOperation({ kind: 'write', schema: deleteSellerGoalArgsSchema,
            handler: async (id: string, revision: number) => service.delete(await requestActor(), id, revision) }),
    });
}

export const handleSellerGoalsApi = createSellerGoalsApi();
