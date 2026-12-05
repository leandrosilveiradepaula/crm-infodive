import { requirePermission } from '../lib/server-authorization';
import { requireAuditedAdminAction } from '../lib/admin-audit';
import {
    listIntegrations,
    listApiKeys,
    listWebhooks,
    mutateRegistration,
    normalizeWebhookDraft,
} from '../lib/integration-registration';
import type { WebhookDraftInput } from '../contracts/integration';

export async function getIntegrations() {
    return listIntegrations(await requirePermission('integrations:manage'));
}

export async function getApiKeys() {
    return listApiKeys(await requirePermission('integrations:manage'));
}

export async function getWebhooks() {
    return listWebhooks(await requirePermission('integrations:manage'));
}

export async function toggleIntegrationStatus(id: string, currentStatus: string) {
    const ctx = await requireAuditedAdminAction('integrations.toggle');
    if (!['connected', 'error'].includes(currentStatus)) {
        throw new Error('Conexão externa ainda não suportada neste cadastro.');
    }
    return mutateRegistration(
        ctx,
        'integration',
        'disconnect',
        id,
        { expected_status: currentStatus },
        'disconnected',
    );
}

export async function createApiKey(_name: string) {
    void _name;
    await requireAuditedAdminAction('integrations.apikey.create');
    throw new Error('Emissão indisponível: nenhum endpoint de API foi habilitado para estas chaves.');
}

export async function revokeApiKey(id: string) {
    const ctx = await requireAuditedAdminAction('integrations.apikey.revoke');
    return mutateRegistration(ctx, 'api_key', 'revoke', id, {}, 'revoked');
}

export async function deleteApiKey(_id: string) {
    void _id;
    await requireAuditedAdminAction('integrations.apikey.delete');
    throw new Error('Registro legado preservado. A exclusão permanente não está habilitada.');
}

export async function createWebhook(input: WebhookDraftInput) {
    const ctx = await requireAuditedAdminAction('integrations.webhook.create');
    if (input?.status !== undefined && input.status !== 'inactive') {
        throw new Error('O webhook deve ser registrado pausado.');
    }
    const fields = normalizeWebhookDraft(input);
    return mutateRegistration(ctx, 'webhook', 'create_draft', null, fields, 'inactive');
}

export async function pauseWebhook(id: string) {
    const ctx = await requireAuditedAdminAction('integrations.webhook.pause');
    return mutateRegistration(ctx, 'webhook', 'pause', id, {}, 'inactive');
}

export async function deleteWebhook(id: string) {
    const ctx = await requireAuditedAdminAction('integrations.webhook.delete');
    return mutateRegistration(ctx, 'webhook', 'delete_draft', id, {}, 'deleted');
}
