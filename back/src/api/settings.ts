import { requireSessionContext } from '../lib/auth-server';
import { requireAuditedAdminAction } from '../lib/admin-audit';
import { UserService } from '../services/UserService';
import { SettingsService, createOrganizationSettingsService } from '../services/SettingsService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';
import { organizationReadArgsSchema, organizationSaveArgsSchema, organizationLogoUploadArgsSchema, organizationLogoConfirmArgsSchema, type OrganizationSettingsInput, type OrganizationLogoUploadInput } from '../contracts/organization';
import type { ConfirmFileUploadInput } from '../contracts/stored-file';
import { requireRequestActor } from '../lib/request-actor';

// ─── MY PROFILE ─────────────────────────────────────────────────────────────

export async function updateMyProfile(data: { full_name?: string; phone?: string }) {
    const { userId, organizationId } = await requireSessionContext();
    return await UserService.updateMyProfile(userId, organizationId, data);
}

// ─── ORGANIZATION SETTINGS ──────────────────────────────────────────────────

export async function getOrgSettings() {
    const { organizationId } = await requireSessionContext();
    return await SettingsService.getOrgSettings(organizationId);
}

export async function saveOrgSettings(settings: unknown) {
    const actor = await requireRequestActor();
    return createOrganizationSettingsService().saveOrganization(actor, settings);
}

// ─── PIPELINE STAGES ────────────────────────────────────────────────────────

export async function getPipelineStages() {
    const { organizationId, userId } = await requireSessionContext();
    return await SettingsService.getPipelineStages(userId, organizationId);
}

export async function savePipelineStages(order: unknown, revision: unknown = null) {
    const { organizationId, userId } = await requireAuditedAdminAction('pipeline.save');
    return await SettingsService.savePipelineStages(userId, organizationId, order, revision);
}

export function createSettingsApi(deps: {
    requireActor?: typeof requireRequestActor;
    organizationService?: ReturnType<typeof createOrganizationSettingsService>;
} = {}) {
    const requireActor = deps.requireActor ?? requireRequestActor;
    const service = deps.organizationService ?? createOrganizationSettingsService();
    return createDomainRpcHandler('settings', {
    updateMyProfile,
    getOrgSettings,
    getOrganization: declareRpcOperation({ schema: organizationReadArgsSchema, kind: 'read',
        handler: async () => service.getOrganization(await requireActor()) }),
    saveOrgSettings: declareRpcOperation({ schema: organizationSaveArgsSchema, kind: 'write',
        handler: async (input: OrganizationSettingsInput) => service.saveOrganization(await requireActor(), input) }),
    requestLogoUpload: declareRpcOperation({ schema: organizationLogoUploadArgsSchema, kind: 'write',
        handler: async (input: OrganizationLogoUploadInput) => service.requestLogoUpload(await requireActor(), input) }),
    confirmLogoUpload: declareRpcOperation({ schema: organizationLogoConfirmArgsSchema, kind: 'write',
        handler: async (input: ConfirmFileUploadInput) => service.confirmLogoUpload(await requireActor(), input) }),
    getOrganizationLogo: declareRpcOperation({ schema: organizationReadArgsSchema, kind: 'read',
        handler: async () => service.getOrganizationLogo(await requireActor()) }),
    getPipelineStages,
    savePipelineStages,
    });
}

export const handleSettingsApi = createSettingsApi();
