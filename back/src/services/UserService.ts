import { createAdminClient } from '../lib/supabase/admin';
import type { Profile } from '../contracts/profile';
import type { UserProfile } from '../contracts/user';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { adminProfilePatch, assignableRole, displayRole } from '../lib/profile-write-contract';

export class UserService {
    static async getUserProfile(userId: string, organizationId: string) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .eq('organization_id', organizationId)
            .single();

        if (error) return { success: false, error: 'Não foi possível carregar o usuário.' };
        return { success: true, data };
    }

    static async getUsers(organizationId: string): Promise<{ users: UserProfile[]; error: string | null }> {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('organization_id', organizationId)
            .order('full_name');

        if (error) return { users: [], error: 'Não foi possível carregar os usuários.' };

        const users: UserProfile[] = (data || []).map((item) => ({
            id: item.id,
            name: item.full_name || 'Usuário Sem Nome',
            email: item.email || '',
            phone: item.phone || '',
            role: displayRole(item.role || '') as UserProfile['role'],
            roles: Array.isArray(item.roles) ? (item.roles.map(displayRole) as UserProfile['roles']) : [],
            status: item.status === 'inactive' ? 'inactive' : 'active',
            lastLogin: item.updated_at ? new Date(item.updated_at).toLocaleDateString('pt-BR') : 'N/A',
            avatar: item.full_name
                ? item.full_name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()
                : 'U',
            monthly_goal: item.monthly_goal || 0,
            yearly_goal: item.yearly_goal || 0,
            commission_rules: (item.commission_rules as unknown as UserProfile['commission_rules']) || {
                hardware: { new: 0, base: 0 },
                software: { new: 0, base: 0 },
                services: { new: 0, base: 0 },
            },
            quarterly_goals: (item.quarterly_goals as unknown as UserProfile['quarterly_goals']) || {
                q1: 0,
                q2: 0,
                q3: 0,
                q4: 0,
            },
        }));

        return { users, error: null };
    }

    private static async writeProfile(userId: string, organizationId: string, fields: Record<string, unknown>) {
        try {
            const { data, error } = await createAdminClient().from('profiles')
                .update(fields).eq('id', userId).eq('organization_id', organizationId)
                .select('id,organization_id').maybeSingle();
            if (error || data?.id !== userId || data.organization_id !== organizationId) {
                return { success: false, error: 'Atualização do perfil não confirmada.' };
            }
            return { success: true };
        } catch {
            return { success: false, error: 'Atualização do perfil não confirmada.' };
        }
    }

    static async updateUserRole(userId: string, organizationId: string, role: string) {
        const dbRole = assignableRole(role);
        if (!dbRole) return { success: false, error: 'Função de acesso inválida.' };
        return this.writeProfile(userId, organizationId, { role: dbRole });
    }

    static async updateUserProfile(userId: string, organizationId: string, updates: Partial<Profile> & {name?: string}) {
        const patch = adminProfilePatch(updates);
        if (!patch) return { success: false, error: 'Campos de perfil inválidos.' };
        return this.writeProfile(userId, organizationId, { ...patch, updated_at: new Date().toISOString() });
    }

    // The Server Action's TypeScript argument is NOT runtime validation.
    // A caller can send arbitrary JSON keys. NEVER spread that object into a
    // service_role write (otherwise role, status and org can be escalated).
    static async updateMyProfile(userId: string, organizationId: string, data: { full_name?: string; phone?: string }) {
        if (!data || typeof data !== 'object' || Array.isArray(data) ||
            Object.keys(data).some(key => key !== 'full_name' && key !== 'phone') ||
            (data.full_name !== undefined && (typeof data.full_name !== 'string' || data.full_name.length > 160)) ||
            (data.phone !== undefined && (typeof data.phone !== 'string' || data.phone.length > 60))) {
            return { success: false, error: 'Campos inválidos para atualização do perfil.' };
        }
        const safeUpdates: { full_name?: string; phone?: string; updated_at: string } = {
            updated_at: new Date().toISOString(),
        };
        if (data.full_name !== undefined) safeUpdates.full_name = data.full_name;
        if (data.phone !== undefined) safeUpdates.phone = data.phone;
        return this.writeProfile(userId, organizationId, safeUpdates);
    }

    static async archiveUser(userId: string, organizationId: string, actorId: string, newOwnerId?: string) {
        try {
            const { data, error } = await createAdminClient().rpc('crm_archive_user_atomic', {
                p_org: organizationId, p_actor: actorId, p_target: userId,
                p_new_owner: newOwnerId && newOwnerId !== 'none' ? newOwnerId : null,
            });
            if (error || data?.success !== true || data.id !== userId) {
                return { success: false, error: commercialRpcError(error, 'Arquivamento do usuário não confirmado.') };
            }
            return { success: true };
        } catch {
            return { success: false, error: 'Não foi possível arquivar o usuário.' };
        }
    }
}
