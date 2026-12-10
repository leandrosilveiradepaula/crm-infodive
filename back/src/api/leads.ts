import type { Actor } from '../db/actor';
import {
    createLeadArgsSchema,
    deleteLeadArgsSchema,
    listLeadsArgsSchema,
    updateLeadArgsSchema,
    type CreateLeadInput,
    type Lead,
    type UpdateLeadPatch,
} from '../contracts/lead';
import { requireRequestActor } from '../lib/request-actor';
import { requirePermission } from '../lib/server-authorization';
import { createLeadsService, LeadService } from '../services/LeadService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export async function convertLeadToDeal(leadId: string, conversionData: Partial<Lead>) {
    const { userId, organizationId } = await requirePermission('leads:edit');
    return await LeadService.convertLeadToDeal(userId, organizationId, leadId, conversionData);
}

export function createLeadsApi(deps: {
    requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createLeadsService>;
} = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createLeadsService();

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
        // Legacy bridge until Story 6.2 ports lead conversion after accounts/contacts/opportunities exist.
        convertLeadToDeal,
    });
}

export const handleLeadsApi = createLeadsApi();
