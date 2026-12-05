import { createAdminClient } from '../lib/supabase/admin';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import { requireAuditedAdminAction } from '../lib/admin-audit';
import { logOperationalError } from '../lib/operational-telemetry';
import { UserService } from '../services/UserService';
import { SettingsService } from '../services/SettingsService';
import { getAuditLogs, createAuditLog, type AuditLog } from '../services/AuditService';
import type { OrgSettings } from '../contracts/settings';
import type { Profile } from '../contracts/profile';
import type { UserProfile } from '../contracts/user';
import { createDomainRpcHandler } from './rpc-handler';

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

        const mapRole = (r: string): UserProfile['role'] => {
            if (r === 'vendedor') return 'sales';
            if (r === 'admin') return 'admin';
            if (r === 'manager') return 'manager';
            return 'sales';
        };

        const mapped: UserProfile[] = (data || []).map((item) => ({
            id: item.id,
            name: item.full_name || 'Usuário Sem Nome',
            email: item.email || (typeof item.raw_user_meta_data?.email === 'string' ? item.raw_user_meta_data.email : ''),
            phone: item.phone || '',
            role: mapRole(item.role),
            roles: (item.roles || []).map((r: string) => mapRole(r)),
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
        const dbUpdates: Record<string, unknown> = {
            full_name: updates.name,
            phone: updates.phone,
            email: updates.email,
        };

        if (updates.role) {
            if (updates.role === 'sales') dbUpdates.role = 'vendedor';
            else dbUpdates.role = updates.role;
        }

        if (updates.roles) {
            const mappedRoles = updates.roles.map((r) => (r === 'sales' ? 'vendedor' : r));
            dbUpdates.roles = mappedRoles;
            dbUpdates.role = mappedRoles[0] || 'vendedor';
        }

        if (updates.status) dbUpdates.status = updates.status;

        Object.keys(dbUpdates).forEach((key) => {
            if (dbUpdates[key] === undefined) delete dbUpdates[key];
        });

        const { data: updatedProfile, error } = await supabase
            .from('profiles')
            .update(dbUpdates)
            .eq('id', updateId)
            .eq('organization_id', organizationId)
            .select('id')
            .maybeSingle();

        if (error) throw error;
        if (!updatedProfile || updatedProfile.id !== updateId) {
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
    return await UserService.createInvitation(email, role, organizationId, userId);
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

// ─── AUDIT LOGS ─────────────────────────────────────────────────────────────

export { getAuditLogs, createAuditLog };

export const handleSettingsApi = createDomainRpcHandler('settings', {
    getUsers,
    getUserProfiles,
    updateUserRole,
    archiveUserAction,
    updateUserProfile,
    updateUserAction,
    createInvitationAction,
    updateMyProfile,
    getOrgSettings,
    saveOrgSettings,
    getPipelineStages,
    savePipelineStages,
    getAuditLogs,
    createAuditLog,
});
