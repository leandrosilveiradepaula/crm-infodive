import {
    getIntegrations,
    getApiKeys,
    getWebhooks,
    toggleIntegrationStatus,
    createApiKey,
    revokeApiKey,
    deleteApiKey,
    createWebhook,
    pauseWebhook,
    deleteWebhook,
} from '../services/IntegrationService';
import { createDomainRpcHandler } from './rpc-handler';

export {
    getIntegrations,
    getApiKeys,
    getWebhooks,
    toggleIntegrationStatus,
    createApiKey,
    revokeApiKey,
    deleteApiKey,
    createWebhook,
    pauseWebhook,
    deleteWebhook,
};

export const handleIntegrationsApi = createDomainRpcHandler('integrations', {
    getIntegrations,
    getApiKeys,
    getWebhooks,
    toggleIntegrationStatus,
    createApiKey,
    revokeApiKey,
    deleteApiKey,
    createWebhook,
    pauseWebhook,
    deleteWebhook,
});
