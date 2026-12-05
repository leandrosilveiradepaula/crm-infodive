import { callDomainApi } from './rpc-client';
import type { Automation, AutomationExecution, EmailTemplate } from '@crm/back/contracts/automation';

const ENDPOINT = '/api/crm/automations';

export type AutomationMutationResult =
    | { success: true; data: Automation }
    | { success: false; error: string };

export type AutomationDeleteResult = { success: true } | { success: false; error: string };

export async function getAutomationWorkspace(): Promise<{
    automations: Automation[];
    canManage: boolean;
}> {
    return callDomainApi<{ automations: Automation[]; canManage: boolean }>(
        ENDPOINT,
        'getAutomationWorkspace',
    );
}

export async function getAutomations(): Promise<Automation[]> {
    return callDomainApi<Automation[]>(ENDPOINT, 'getAutomations');
}

export async function getAutomationHistory(
    id: string,
): Promise<{ automation: Automation; history: AutomationExecution[] }> {
    return callDomainApi<{ automation: Automation; history: AutomationExecution[] }>(
        ENDPOINT,
        'getAutomationHistory',
        [id],
    );
}

export async function createAutomation(
    automation: Partial<Automation>,
): Promise<AutomationMutationResult> {
    return callDomainApi<AutomationMutationResult>(ENDPOINT, 'createAutomation', [automation]);
}

export async function updateAutomation(
    id: string,
    automation: Partial<Automation>,
): Promise<AutomationMutationResult> {
    return callDomainApi<AutomationMutationResult>(ENDPOINT, 'updateAutomation', [id, automation]);
}

export async function toggleAutomation(
    id: string,
    enabled: boolean,
    revision: string,
): Promise<AutomationMutationResult> {
    return callDomainApi<AutomationMutationResult>(ENDPOINT, 'toggleAutomation', [
        id,
        enabled,
        revision,
    ]);
}

export async function deleteAutomation(
    id: string,
    revision: string,
): Promise<AutomationDeleteResult> {
    return callDomainApi<AutomationDeleteResult>(ENDPOINT, 'deleteAutomation', [id, revision]);
}

export async function getTemplates(): Promise<EmailTemplate[]> {
    return callDomainApi<EmailTemplate[]>(ENDPOINT, 'getTemplates');
}
