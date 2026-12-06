'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { UserProfile } from '@/hooks/useUsers';
import { requirePermission } from '@/lib/server-authorization';
import { requireAuditedAdminAction } from '@/lib/admin-audit';
import { UserService } from '@/services/UserService';
import { revalidatePath } from 'next/cache';
import { adminProfilePatch, displayRole } from '../../../lib/profile-write-contract';

export async function getUsers() {
    const { organizationId } = await requirePermission('settings:manage_users');
    const supabase = createAdminClient();

    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('organization_id', organizationId);

        if (error) throw error;

        const mapped: UserProfile[] = (data || []).map((item: any) => ({
            id: item.id,
            name: item.full_name || 'Usuário Sem Nome',
            email: item.email || (item.raw_user_meta_data?.email) || '',
            phone: item.phone || '',
            role: displayRole(item.role) as UserProfile['role'], // Legacy support
            roles: (item.roles || []).map((r: string) => displayRole(r)) as UserProfile['roles'], // New multi-role
            status: item.status || 'active',
            lastLogin: item.updated_at ? new Date(item.updated_at).toLocaleDateString() : 'N/A',
            avatar: item.full_name ? item.full_name.split(' ').map((n: any) => n[0]).join('').substring(0, 2).toUpperCase() : 'U',
            monthly_goal: item.monthly_goal || 0,
            yearly_goal: item.yearly_goal || 0,
            commission_rate: item.commission_rate || 0,
            commission_rules: item.commission_rules || {
                hardware: { new: 0, base: 0 },
                software: { new: 0, base: 0 },
                services: { new: 0, base: 0 },
                campaigns: []
            },
            quarterly_goals: item.quarterly_goals || { q1: 0, q2: 0, q3: 0, q4: 0 }
        }));

        return { success: true, data: mapped };
    } catch (error: any) {
        console.error('Error fetching users:', error);
        return { success: false, error: error.message };
    }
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
    } catch (error: any) {
        console.error('Error updating user caught in action:', error);
        return { success: false, error: error.message };
    }
}

export async function archiveUserAction(archiveId: string, newOwnerId?: string) {
    const { organizationId, userId: actorId } = await requireAuditedAdminAction('users.archive');
    if (actorId === archiveId) throw new Error('Forbidden: cannot archive your own admin identity');
    const result = await UserService.archiveUser(archiveId, organizationId, actorId, newOwnerId);
    if (result.success) {
        revalidatePath('/settings');
        revalidatePath('/pipeline');
    }
    return result;
}
