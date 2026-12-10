import type { Campaign, CampaignCreate, CampaignList, CampaignUpdate } from '@crm/back/contracts/campaign';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/campaigns';
export const listCampaigns = () => callDomainApi<CampaignList>(ENDPOINT, 'listCampaigns');
export const createCampaign = (input: CampaignCreate) => callDomainApi<Campaign>(ENDPOINT, 'createCampaign', [input]);
export const updateCampaign = (id: string, input: CampaignUpdate) => callDomainApi<Campaign>(ENDPOINT, 'updateCampaign', [id, input]);
export const deleteCampaign = (id: string, revision: number) => callDomainApi<{ id: string }>(ENDPOINT, 'deleteCampaign', [id, revision]);
