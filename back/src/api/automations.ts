import { createDomainRpcHandler } from './rpc-handler';
import type { Automation, EmailTemplate } from '../contracts/automation';
import { requireSessionContext } from '../lib/auth-server';
import { AutomationService } from '../services/AutomationService';

export async function getAutomationWorkspace() {
    const { userId, organizationId } = await requireSessionContext();
    return AutomationService.getWorkspace(userId, organizationId);
}

export async function getAutomations(): Promise<Automation[]> {
    return (await getAutomationWorkspace()).automations;
}

export async function getAutomationHistory(id: string) {
    const { userId, organizationId } = await requireSessionContext();
    return AutomationService.getHistory(userId, organizationId, id);
}

export async function createAutomation(automation: Partial<Automation>) {
    const { userId, organizationId } = await requireSessionContext();
    return await AutomationService.createAutomation(userId, organizationId, automation);
}

export async function updateAutomation(id: string, automation: Partial<Automation>) {
    const { userId, organizationId } = await requireSessionContext();
    return await AutomationService.updateAutomation(userId, id, organizationId, automation);
}

export async function toggleAutomation(id: string, enabled: boolean, revision: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await AutomationService.toggleAutomation(userId, id, organizationId, enabled, revision);
}

export async function deleteAutomation(id: string, revision: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await AutomationService.deleteAutomation(userId, id, organizationId, revision);
}

export async function getTemplates(): Promise<EmailTemplate[]> {
    const { userId, organizationId } = await requireSessionContext();
    return AutomationService.getTemplates(userId, organizationId);
}

export const handleAutomationsApi = createDomainRpcHandler('automations', {
    getAutomationWorkspace,
    getAutomations,
    getAutomationHistory,
    createAutomation,
    updateAutomation,
    toggleAutomation,
    deleteAutomation,
    getTemplates,
});
