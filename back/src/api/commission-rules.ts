import type { Actor } from '../db/actor';
import { commissionRulesCreateArgsSchema, commissionRulesDeleteArgsSchema, commissionRulesListArgsSchema,
    commissionRulesUpdateArgsSchema, type CommissionRuleCreate, type CommissionRuleUpdate } from '../contracts/commission-rules';
import { requireRequestActor } from '../lib/request-actor';
import { createCommissionRulesService } from '../services/CommissionRulesService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createCommissionRulesApi(deps: { requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createCommissionRulesService> } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createCommissionRulesService();
    return createDomainRpcHandler('commission-rules', {
        listRules: declareRpcOperation({ kind: 'read', schema: commissionRulesListArgsSchema,
            handler: async (input: { seller_id?: string }) => service.list(await requestActor(), input) }),
        createRule: declareRpcOperation({ kind: 'write', schema: commissionRulesCreateArgsSchema,
            handler: async (input: CommissionRuleCreate) => service.create(await requestActor(), input) }),
        updateRule: declareRpcOperation({ kind: 'write', schema: commissionRulesUpdateArgsSchema,
            handler: async (id: string, input: CommissionRuleUpdate) => service.update(await requestActor(), id, input) }),
        deleteRule: declareRpcOperation({ kind: 'write', schema: commissionRulesDeleteArgsSchema,
            handler: async (id: string, revision: number) => service.delete(await requestActor(), id, revision) }),
    });
}

export const handleCommissionRulesApi = createCommissionRulesApi();
