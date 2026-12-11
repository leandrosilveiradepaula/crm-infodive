import { createDeliveryArgsSchema, deliveryOrderArgsSchema, issueAcceptanceTermArgsSchema, updateDeliveryArgsSchema,
    type CreateDeliveryInput, type UpdateDeliveryInput } from '../contracts/handover';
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
