import { callDomainApi } from './rpc-client';
import type { Lead } from '@crm/back/contracts/lead';

const ENDPOINT = '/api/crm/leads';

export async function getLeads(): Promise<Lead[]> {
    return callDomainApi<Lead[]>(ENDPOINT, 'getLeads');
}

export async function createLead(lead: Partial<Lead>): Promise<Lead> {
    return callDomainApi<Lead>(ENDPOINT, 'createLead', [lead]);
}

export async function updateLead(id: string, updates: Partial<Lead>): Promise<void> {
    await callDomainApi<null>(ENDPOINT, 'updateLead', [id, updates]);
}

export async function deleteLead(id: string): Promise<void> {
    await callDomainApi<null>(ENDPOINT, 'deleteLead', [id]);
}

export async function convertLeadToDeal(
    leadId: string,
    conversionData: Partial<Lead>,
): Promise<{
    success: true;
    account_id: string;
    contact_id: string;
    deal_id: string;
    replayed: boolean;
}> {
    return callDomainApi<{
        success: true;
        account_id: string;
        contact_id: string;
        deal_id: string;
        replayed: boolean;
    }>(ENDPOINT, 'convertLeadToDeal', [leadId, conversionData]);
}
