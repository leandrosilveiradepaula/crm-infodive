import { callDomainApi } from './rpc-client';
import type { CreateLeadInput, Lead, UpdateLeadPatch } from '@crm/back/contracts/lead';

const ENDPOINT = '/api/crm/leads';

export async function getLeads(): Promise<Lead[]> {
    return callDomainApi<Lead[]>(ENDPOINT, 'getLeads', []);
}

export async function createLead(lead: CreateLeadInput): Promise<Lead> {
    return callDomainApi<Lead>(ENDPOINT, 'createLead', [lead]);
}

export async function updateLead(id: string, updates: UpdateLeadPatch): Promise<Lead> {
    return callDomainApi<Lead>(ENDPOINT, 'updateLead', [id, updates]);
}

export async function deleteLead(id: string): Promise<{ id: string }> {
    return callDomainApi<{ id: string }>(ENDPOINT, 'deleteLead', [id]);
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
