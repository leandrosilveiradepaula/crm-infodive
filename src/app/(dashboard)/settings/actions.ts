'use server';

import { revalidatePath } from 'next/cache';
import { UserService } from '@/services/UserService';
import { SettingsService } from '@/services/SettingsService';
import { requireSessionContext } from '@/lib/auth-server';
import { requirePermission } from '@/lib/server-authorization';
import { requireAuditedAdminAction } from '@/lib/admin-audit';
import { issueInvitation } from '../../../lib/invitation-onboarding';

// ─── USERS ──────────────────────────────────────────────────────────────────

export async function getUsers() {
    const { organizationId } = await requirePermission('settings:manage_users');
    return await UserService.getUsers(organizationId);
}

export async function updateUserRole(userId: string, role: string) {
    const { organizationId, userId: actorId } = await requireAuditedAdminAction('users.update_role');
    const result = await UserService.updateUserRole(userId, organizationId, actorId, role);
    if (result.success) revalidatePath('/settings');
    return result;
}

export async function archiveUserAction(userId: string, newOwnerId?: string) {
    const { organizationId, userId: actorId } = await requireAuditedAdminAction('users.archive');
    if (actorId === userId) throw new Error('Forbidden: cannot archive your own admin identity');
    const result = await UserService.archiveUser(userId, organizationId, actorId, newOwnerId);
    if (result.success) {
        revalidatePath('/settings');
        revalidatePath('/pipeline');
    }
    return result;
}

export async function updateUserProfile(userId: string, updates: {
    name?: string;
    phone?: string;
    email?: string;
    role?: string;
    roles?: string[];
}) {
    const { organizationId, userId: actorId } = await requireAuditedAdminAction('users.update');
    const result = await UserService.updateUserProfile(userId, organizationId, actorId, updates);
    if (result.success) revalidatePath('/settings');
    return result;
}

export async function createInvitationAction(email: string, role: string) {
    const { organizationId, userId } = await requireAuditedAdminAction('users.invite');
    return await issueInvitation(email, role, organizationId, userId);
}


// ─── MY PROFILE ─────────────────────────────────────────────────────────────

export async function updateMyProfile(data: { full_name?: string; phone?: string }) {
    const { userId, organizationId } = await requireSessionContext();
    const result = await UserService.updateMyProfile(userId, organizationId, data);
    if (result.success) revalidatePath('/settings');
    return result;
}

// ─── ORGANIZATION SETTINGS ───────────────────────────────────────────────────

export async function getOrgSettings() {
    const { organizationId } = await requireSessionContext();
    return await SettingsService.getOrgSettings(organizationId);
}

export async function saveOrgSettings(settings: any) {
    const { organizationId, userId: actorId } = await requireAuditedAdminAction('organization.save');
    const result = await SettingsService.saveOrgSettings(organizationId, actorId, settings);
    if (result.success) revalidatePath('/settings');
    return result;
}

// ─── PIPELINE STAGES ─────────────────────────────────────────────────────────

export async function getPipelineStages() {
    const { organizationId, userId } = await requireSessionContext();
    return await SettingsService.getPipelineStages(userId, organizationId);
}

export async function savePipelineStages(order: unknown, revision: unknown = null) {
    const { organizationId, userId } = await requireAuditedAdminAction('pipeline.save');
    const result = await SettingsService.savePipelineStages(userId, organizationId, order, revision);
    if (result.success) {
        revalidatePath('/settings');
        revalidatePath('/pipeline');
    }
    return result;
}
