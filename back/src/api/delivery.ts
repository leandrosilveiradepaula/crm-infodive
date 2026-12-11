import { z } from 'zod';
import { createDeliveryArgsSchema, deliveryOrderArgsSchema, issueAcceptanceTermArgsSchema, saveDeliveryTemplateArgsSchema, updateDeliveryArgsSchema,
    type CreateDeliveryInput, type SaveDeliveryTemplateInput, type UpdateDeliveryInput } from '../contracts/handover';
import { requireRequestActor } from '../lib/request-actor';
import { createHandoverService } from '../services/HandoverService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createDeliveryApi(deps: {
    requestActor?: typeof requireRequestActor;
    service?: ReturnType<typeof createHandoverService>;
} = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createHandoverService();
    return createDomainRpcHandler('delivery', {
        listDeliveryTemplates: declareRpcOperation({ kind: 'read', schema: z.tuple([]),
            handler: async () => service.listTemplates(await requestActor()) }),
        saveDeliveryTemplate: declareRpcOperation({ kind: 'write', schema: saveDeliveryTemplateArgsSchema,
            handler: async (input: SaveDeliveryTemplateInput) => service.saveTemplate(await requestActor(), input) }),
        getDeliveryChecklist: declareRpcOperation({ kind: 'read', schema: deliveryOrderArgsSchema,
            handler: async (orderId: string) => service.get(await requestActor(), orderId) }),
        createDeliveryChecklist: declareRpcOperation({ kind: 'write', schema: createDeliveryArgsSchema,
            handler: async (orderId: string, input: CreateDeliveryInput) => service.create(await requestActor(), orderId, input.responsible_id) }),
        updateDeliveryChecklist: declareRpcOperation({ kind: 'write', schema: updateDeliveryArgsSchema,
            handler: async (orderId: string, input: UpdateDeliveryInput) => service.update(await requestActor(), orderId, input) }),
        issueAcceptanceTerm: declareRpcOperation({ kind: 'write', schema: issueAcceptanceTermArgsSchema,
            handler: async (orderId: string, revision: number) => service.issueTerm(await requestActor(), orderId, revision) }),
        getAcceptanceTermDownload: declareRpcOperation({ kind: 'read', schema: deliveryOrderArgsSchema,
            handler: async (orderId: string) => service.downloadTerm(await requestActor(), orderId) }),
    });
}

export const handleDeliveryApi = createDeliveryApi();
