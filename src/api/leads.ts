import { createDomainRpcHandler } from './rpc-handler';
import type { Lead } from '../contracts/lead';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import { LeadService } from '../services/LeadService';

export async function getLeads() {
    const { userId, organizationId } = await requireSessionContext();
    return await LeadService.getLeads(userId, organizationId);
}

export async function createLead(lead: Partial<Lead>) {
    const { userId, organizationId } = await requirePermission('leads:create');
    return await LeadService.createLead(userId, organizationId, lead);
}

export async function updateLead(id: string, updates: Partial<Lead>) {
    const { userId, organizationId } = await requirePermission('leads:edit');
    await LeadService.updateLead(userId, id, organizationId, updates);
}

export async function deleteLead(id: string) {
    const { userId, organizationId } = await requirePermission('leads:delete');
    await LeadService.deleteLead(userId, id, organizationId);
}

export async function convertLeadToDeal(leadId: string, conversionData: Partial<Lead>) {
    const { userId, organizationId } = await requirePermission('leads:edit');
    return await LeadService.convertLeadToDeal(userId, organizationId, leadId, conversionData);
}

export const handleLeadsApi = createDomainRpcHandler('leads', {
    getLeads,
    createLead,
    updateLead,
    deleteLead,
    convertLeadToDeal,
});
