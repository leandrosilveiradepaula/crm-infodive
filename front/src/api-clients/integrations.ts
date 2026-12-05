import type {
    ApiKey,
    Integration,
    Webhook,
    WebhookDraftInput,
} from '@crm/back/contracts/integration';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/integrations';

export interface IntegrationMutationReceipt {
    success: true;
    id: string;
    status: string;
}

export async function getIntegrations(): Promise<Integration[]> {
    return callDomainApi<Integration[]>(ENDPOINT, 'getIntegrations', []);
}

export async function getApiKeys(): Promise<ApiKey[]> {
    return callDomainApi<ApiKey[]>(ENDPOINT, 'getApiKeys', []);
}

export async function getWebhooks(): Promise<Webhook[]> {
    return callDomainApi<Webhook[]>(ENDPOINT, 'getWebhooks', []);
}

export async function toggleIntegrationStatus(
    id: string,
    currentStatus: string,
): Promise<IntegrationMutationReceipt> {
    return callDomainApi<IntegrationMutationReceipt>(ENDPOINT, 'toggleIntegrationStatus', [
        id,
        currentStatus,
    ]);
}

export async function createApiKey(name: string): Promise<never> {
    return callDomainApi<never>(ENDPOINT, 'createApiKey', [name]);
}

export async function revokeApiKey(id: string): Promise<IntegrationMutationReceipt> {
    return callDomainApi<IntegrationMutationReceipt>(ENDPOINT, 'revokeApiKey', [id]);
}

export async function deleteApiKey(id: string): Promise<never> {
    return callDomainApi<never>(ENDPOINT, 'deleteApiKey', [id]);
}

export async function createWebhook(
    input: WebhookDraftInput,
): Promise<IntegrationMutationReceipt> {
    return callDomainApi<IntegrationMutationReceipt>(ENDPOINT, 'createWebhook', [input]);
}

export async function pauseWebhook(id: string): Promise<IntegrationMutationReceipt> {
    return callDomainApi<IntegrationMutationReceipt>(ENDPOINT, 'pauseWebhook', [id]);
}

export async function deleteWebhook(id: string): Promise<IntegrationMutationReceipt> {
    return callDomainApi<IntegrationMutationReceipt>(ENDPOINT, 'deleteWebhook', [id]);
}
