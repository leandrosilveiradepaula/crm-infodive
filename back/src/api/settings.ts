import { createAdminClient } from '../lib/supabase/admin';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import { requireAuditedAdminAction } from '../lib/admin-audit';
import { logOperationalError } from '../lib/operational-telemetry';
import { UserService } from '../services/UserService';
import { SettingsService, createOrganizationSettingsService } from '../services/SettingsService';
import { getAuditLogs, createAuditLog, type AuditLog } from '../services/AuditService';
import type { Profile } from '../contracts/profile';
import type { UserProfile } from '../contracts/user';
import { issueInvitation } from '../lib/invitation-onboarding';
import { adminProfilePatch, displayRole } from '../lib/profile-write-contract';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';
import { organizationReadArgsSchema, organizationSaveArgsSchema, organizationLogoUploadArgsSchema, organizationLogoConfirmArgsSchema, type OrganizationSettingsInput, type OrganizationLogoUploadInput } from '../contracts/organization';
import type { ConfirmFileUploadInput } from '../contracts/stored-file';
import { requireRequestActor } from '../lib/request-actor';

export type { AuditLog };

export interface UpdateUserProfileInput {
    name?: string;
    full_name?: string;
    phone?: string;
    email?: string;
    role?: string;
    roles?: string[];
}

export type GetUsersResult =
    | { success: true; data: UserProfile[]; users: UserProfile[]; error: null }
    | { success: false; data: UserProfile[]; users: UserProfile[]; error: string };

// ─── USERS ──────────────────────────────────────────────────────────────────

export async function getUsers(): Promise<GetUsersResult> {
    const { organizationId } = await requirePermission('settings:manage_users');
    const result = await UserService.getUsers(organizationId);
    if (result.error) {
        return { success: false, data: [], users: [], error: result.error };
    }
    const users = result.users as UserProfile[];
    return { success: true, data: users, users, error: null };
}

export async function getUserProfiles(): Promise<
    { success: true; data: UserProfile[] } | { success: false; error: string }
> {
    const { organizationId } = await requirePermission('settings:manage_users');
    const supabase = createAdminClient();

    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('organization_id', organizationId);

        if (error) throw error;

        const mapped: UserProfile[] = (data || []).map((item) => ({
            id: item.id,
            name: item.full_name || 'Usuário Sem Nome',
            email: item.email || (typeof item.raw_user_meta_data?.email === 'string' ? item.raw_user_meta_data.email : ''),
            phone: item.phone || '',
            role: displayRole(item.role) as UserProfile['role'],
            roles: (item.roles || []).map((r: string) => displayRole(r)) as UserProfile['roles'],
            status: item.status === 'inactive' ? 'inactive' : 'active',
            lastLogin: item.updated_at ? new Date(item.updated_at).toLocaleDateString() : 'N/A',
            avatar: item.full_name
                ? item.full_name
                      .split(' ')
                      .map((n: string) => n[0])
                      .join('')
                      .substring(0, 2)
                      .toUpperCase()
                : 'U',
            monthly_goal: item.monthly_goal || 0,
            yearly_goal: item.yearly_goal || 0,
            commission_rate: item.commission_rate || 0,
            commission_rules: (item.commission_rules as unknown as UserProfile['commission_rules']) || {
                hardware: { new: 0, base: 0 },
                software: { new: 0, base: 0 },
                services: { new: 0, base: 0 },
                campaigns: [],
            },
            quarterly_goals: (item.quarterly_goals as unknown as UserProfile['quarterly_goals']) || {
                q1: 0,
                q2: 0,
                q3: 0,
                q4: 0,
            },
        }));

        return { success: true, data: mapped };
    } catch (error: unknown) {
        logOperationalError('actions.users.list', error);
        const message = error instanceof Error ? error.message : 'Não foi possível carregar os usuários.';
        return { success: false, error: message };
    }
}

export async function updateUserRole(userId: string, role: string) {
    const { organizationId } = await requireAuditedAdminAction('users.update_role');
    return await UserService.updateUserRole(userId, organizationId, role);
}

export async function archiveUserAction(userId: string, newOwnerId?: string) {
    const { organizationId, userId: actorId } = await requireAuditedAdminAction('users.archive');
    if (actorId === userId) throw new Error('Forbidden: cannot archive your own admin identity');
    return await UserService.archiveUser(userId, organizationId, actorId, newOwnerId);
}

export async function updateUserProfile(userId: string, updates: UpdateUserProfileInput) {
    const { organizationId } = await requireAuditedAdminAction('users.update');
    const payload: Partial<Profile> = {
        full_name: updates.full_name ?? updates.name,
        phone: updates.phone,
        email: updates.email,
        role: updates.role,
        roles: updates.roles,
    };
    return await UserService.updateUserProfile(userId, organizationId, payload);
}

export async function updateUserAction(updateId: string, updates: Partial<UserProfile>) {
    const { organizationId } = await requireAuditedAdminAction('users.update');
    const supabase = createAdminClient();

    try {
        const dbUpdates = adminProfilePatch(updates, true);
        if (!dbUpdates) return { success: false, error: 'Campos de perfil inválidos.' };

        const { data: updatedProfile, error } = await supabase
            .from('profiles')
            .update(dbUpdates)
            .eq('id', updateId)
            .eq('organization_id', organizationId)
            .select('id,organization_id')
            .maybeSingle();

        if (error) throw error;
        if (!updatedProfile || updatedProfile.id !== updateId || updatedProfile.organization_id !== organizationId) {
            return { success: false, error: 'User not found in organization' };
        }

        return { success: true };
    } catch (error: unknown) {
        logOperationalError('actions.users.update', error);
        const message = error instanceof Error ? error.message : 'Não foi possível atualizar o usuário.';
        return { success: false, error: message };
    }
}

export async function createInvitationAction(email: string, role: string) {
    const { organizationId, userId } = await requireAuditedAdminAction('users.invite');
    return await issueInvitation(email, role, organizationId, userId);
}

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

// ─── AUDIT LOGS ─────────────────────────────────────────────────────────────

export { getAuditLogs, createAuditLog };

export function createSettingsApi(deps: {
    requireActor?: typeof requireRequestActor;
    organizationService?: ReturnType<typeof createOrganizationSettingsService>;
} = {}) {
    const requireActor = deps.requireActor ?? requireRequestActor;
    const service = deps.organizationService ?? createOrganizationSettingsService();
    return createDomainRpcHandler('settings', {
    getUsers,
    getUserProfiles,
    updateUserRole,
    archiveUserAction,
    updateUserProfile,
    updateUserAction,
    createInvitationAction,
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
    getAuditLogs,
    createAuditLog,
    });
}

export const handleSettingsApi = createSettingsApi();
