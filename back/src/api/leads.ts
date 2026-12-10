import { CrmApiError } from '../contracts/api-rpc';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import {
    convertLeadArgsSchema,
    createLeadArgsSchema,
    deleteLeadArgsSchema,
    listLeadsArgsSchema,
    updateLeadArgsSchema,
    type CreateLeadInput,
    type LeadConversionInput,
    type UpdateLeadPatch,
} from '../contracts/lead';
import { requireRequestActor } from '../lib/request-actor';
import { roleAllowsPermission } from '../domain/permission-matrix';
import { createLeadsService } from '../services/LeadService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createLeadsApi(deps: {
    runWithActor?: typeof withActor;
    requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createLeadsService>;
} = {}) {
    const resolveActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createLeadsService();

    return (request: Request) => {
        let actor: Promise<Actor> | undefined;
        const requestActor = () => actor ??= resolveActor();
        return createDomainRpcHandler('leads', {
            getLeads: declareRpcOperation({
                kind: 'read',
                schema: listLeadsArgsSchema,
                handler: async () => service.list(await requestActor()),
            }),
            createLead: declareRpcOperation({
                kind: 'write',
                schema: createLeadArgsSchema,
                handler: async (input: CreateLeadInput) => service.create(await requestActor(), input),
            }),
            updateLead: declareRpcOperation({
                kind: 'write',
                schema: updateLeadArgsSchema,
                handler: async (id: string, patch: UpdateLeadPatch) => service.update(await requestActor(), id, patch),
            }),
            deleteLead: declareRpcOperation({
                kind: 'write',
                schema: deleteLeadArgsSchema,
                handler: async (id: string) => service.delete(await requestActor(), id),
            }),
            convertLead: declareRpcOperation({
                kind: 'write',
                schema: convertLeadArgsSchema,
                idempotency: { authorize: async () => {
                    const actor = await requestActor();
                    if (!roleAllowsPermission(actor.role, 'leads:edit')) throw new CrmApiError('CRM_FORBIDDEN');
                    return actor;
                } },
                handler: async (tx: ActorTransaction, id: string, input: LeadConversionInput) =>
                    service.convert(await requestActor(), tx, id, input),
            }),
        }, { withActor: deps.runWithActor })(request);
    };
}

export const handleLeadsApi = createLeadsApi();
