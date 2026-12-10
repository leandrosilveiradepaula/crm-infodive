import { CrmApiError } from '../contracts/api-rpc';
import { applyPlanningScenarioArgsSchema, calculatePlanningArgsSchema, createPlanningScenarioArgsSchema,
    deletePlanningScenarioArgsSchema, listPlanningScenariosArgsSchema, previewPlanningDistributionArgsSchema,
    type PlanningApply, type PlanningDistributionRequest, type PlanningPremises,
    type PlanningScenarioCreate } from '../contracts/planning';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { roleAllowsPermission } from '../domain/permission-matrix';
import { requireRequestActor } from '../lib/request-actor';
import { createPlanningService } from '../services/PlanningService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createPlanningApi(deps: {
    runWithActor?: typeof withActor;
    requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createPlanningService>;
} = {}) {
    const resolveActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createPlanningService({ runWithActor: deps.runWithActor });

    return (request: Request) => {
        let actor: Promise<Actor> | undefined;
        const requestActor = () => actor ??= resolveActor();
        return createDomainRpcHandler('planning', {
            listScenarios: declareRpcOperation({ kind: 'read', schema: listPlanningScenariosArgsSchema,
                handler: async () => service.list(await requestActor()) }),
            calculate: declareRpcOperation({ kind: 'read', schema: calculatePlanningArgsSchema,
                handler: async (premises: PlanningPremises, compareId: string | null) =>
                    service.calculate(await requestActor(), premises, compareId) }),
            previewDistribution: declareRpcOperation({ kind: 'read', schema: previewPlanningDistributionArgsSchema,
                handler: async (input: PlanningDistributionRequest) => service.preview(await requestActor(), input) }),
            createScenario: declareRpcOperation({ kind: 'write', schema: createPlanningScenarioArgsSchema,
                handler: async (input: PlanningScenarioCreate) => service.create(await requestActor(), input) }),
            deleteScenario: declareRpcOperation({ kind: 'write', schema: deletePlanningScenarioArgsSchema,
                handler: async (id: string) => service.delete(await requestActor(), id) }),
            applyScenario: declareRpcOperation({
                kind: 'write',
                schema: applyPlanningScenarioArgsSchema,
                idempotency: { authorize: async () => {
                    const actor = await requestActor();
                    if (!roleAllowsPermission(actor.role, 'planning:edit')) throw new CrmApiError('CRM_FORBIDDEN');
                    return actor;
                } },
                handler: async (tx: ActorTransaction, input: PlanningApply) =>
                    service.apply(await requestActor(), tx, input),
            }),
        }, { withActor: deps.runWithActor })(request);
    };
}

export const handlePlanningApi = createPlanningApi();
