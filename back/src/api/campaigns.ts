import type { Actor } from '../db/actor';
import { createCampaignArgsSchema, deleteCampaignArgsSchema, listCampaignsArgsSchema, updateCampaignArgsSchema,
    type CampaignCreate, type CampaignUpdate } from '../contracts/campaign';
import { requireRequestActor } from '../lib/request-actor';
import { createCampaignService } from '../services/CampaignService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createCampaignsApi(deps: { requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createCampaignService> } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createCampaignService();
    return createDomainRpcHandler('campaigns', {
        listCampaigns: declareRpcOperation({ kind: 'read', schema: listCampaignsArgsSchema,
            handler: async () => service.list(await requestActor()) }),
        createCampaign: declareRpcOperation({ kind: 'write', schema: createCampaignArgsSchema,
            handler: async (input: CampaignCreate) => service.create(await requestActor(), input) }),
        updateCampaign: declareRpcOperation({ kind: 'write', schema: updateCampaignArgsSchema,
            handler: async (id: string, input: CampaignUpdate) => service.update(await requestActor(), id, input) }),
        deleteCampaign: declareRpcOperation({ kind: 'write', schema: deleteCampaignArgsSchema,
            handler: async (id: string, revision: number) => service.delete(await requestActor(), id, revision) }),
    });
}

export const handleCampaignsApi = createCampaignsApi();
