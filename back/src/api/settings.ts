import { requireSessionContext } from '../lib/auth-server';
import { requireAuditedAdminAction } from '../lib/admin-audit';
import { UserService } from '../services/UserService';
import { SettingsService } from '../services/SettingsService';
import type { OrgSettings } from '../contracts/settings';
import { createDomainRpcHandler } from './rpc-handler';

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

export async function saveOrgSettings(settings: OrgSettings) {
    const { organizationId } = await requireAuditedAdminAction('organization.save');
    return await SettingsService.saveOrgSettings(organizationId, settings);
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

export const handleSettingsApi = createDomainRpcHandler('settings', {
    updateMyProfile,
    getOrgSettings,
    saveOrgSettings,
    getPipelineStages,
    savePipelineStages,
});
