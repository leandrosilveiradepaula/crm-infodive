import { createAdminClient } from '../lib/supabase/admin';
import { USER_ROLES } from '../contracts/constants';
import type { Profile } from '../contracts/profile';
import type { UserProfile } from '../contracts/user';
import type { Database } from '../contracts/database';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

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

        const mapRole = (r: string): UserProfile['role'] => {
            if (r === USER_ROLES.VENDEDOR) return USER_ROLES.SALES;
            if (r === USER_ROLES.ADMIN) return USER_ROLES.ADMIN;
            if (r === USER_ROLES.MANAGER) return USER_ROLES.MANAGER;
            if (r === 'support') return 'support';
            return USER_ROLES.SALES;
        };

        const users: UserProfile[] = (data || []).map((item) => ({
            id: item.id,
            name: item.full_name || 'Usuário Sem Nome',
            email: item.email || '',
            phone: item.phone || '',
            role: mapRole(item.role || ''),
            roles: (item.roles || []).map((r) => mapRole(r)),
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

    static async updateUserRole(userId: string, organizationId: string, role: string) {
        const supabase = createAdminClient();
        const dbRole = role === USER_ROLES.SALES ? USER_ROLES.VENDEDOR : role;
        const { error } = await supabase
            .from('profiles')
            .update({ role: dbRole })
            .eq('id', userId)
            .eq('organization_id', organizationId);
        if (error) return { success: false, error: 'Não foi possível atualizar o usuário.' };
        return { success: true };
    }

    static async updateUserProfile(userId: string, organizationId: string, updates: Partial<Profile>) {
        const supabase = createAdminClient();
        const dbUpdates: Database['public']['Tables']['profiles']['Update'] = { updated_at: new Date().toISOString() };
        if (updates.full_name !== undefined) dbUpdates.full_name = updates.full_name;
        if (updates.phone !== undefined) dbUpdates.phone = updates.phone;
        if (updates.email !== undefined) dbUpdates.email = updates.email;
        if (updates.role !== undefined) {
            dbUpdates.role = updates.role === USER_ROLES.SALES ? USER_ROLES.VENDEDOR : updates.role;
        }
        if (updates.roles !== undefined) {
            dbUpdates.roles = updates.roles;
            // Sincronizar compatibilidade caso o array venha primeiro
            if (updates.roles.length > 0) {
                dbUpdates.role = updates.roles[0] === USER_ROLES.SALES ? USER_ROLES.VENDEDOR : updates.roles[0];
            }
        }
        const { error } = await supabase
            .from('profiles')
            .update(dbUpdates)
            .eq('id', userId)
            .eq('organization_id', organizationId);
        if (error) return { success: false, error: 'Não foi possível atualizar o perfil.' };
        return { success: true };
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
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('profiles')
            .update(safeUpdates)
            .eq('id', userId)
            .eq('organization_id', organizationId);

        if (error) return { success: false, error: 'Não foi possível atualizar o perfil.' };
        return { success: true };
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

    static async createInvitation(email: string, role: string, organizationId: string, invitedBy: string) {
        const supabase = createAdminClient();
        
        // Check if user already exists
        const { data: existingUser } = await supabase
            .from('profiles')
            .select('id')
            .eq('email', email)
            .single();
            
        if (existingUser) {
            return { success: false, error: 'Usuário já cadastrado no sistema.' };
        }

        // Set expiration to 7 days from now
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);

        const { data, error } = await supabase
            .from('invitations')
            .insert({
                email,
                role,
                organization_id: organizationId,
                invited_by: invitedBy,
                expires_at: expiresAt.toISOString(),
            })
            .select('id')
            .single();

        if (error) return { success: false, error: 'Não foi possível enviar o convite.' };
        return { success: true, inviteId: data.id };
    }

    static async validateInvitation(inviteId: string) {
        const supabase = createAdminClient();
        
        const { data, error } = await supabase
            .from('invitations')
            .select('*')
            .eq('id', inviteId)
            .eq('status', 'pending')
            .single();

        if (error || !data) {
            return { success: false, error: 'Convite inválido ou não encontrado.' };
        }

        if (new Date(data.expires_at) < new Date()) {
            return { success: false, error: 'Este convite expirou.' };
        }

        return { success: true, data };
    }

    static async acceptInvitation(inviteId: string) {
        const supabase = createAdminClient();
        
        const { error } = await supabase
            .from('invitations')
            .update({ status: 'accepted', updated_at: new Date().toISOString() })
            .eq('id', inviteId);

        if (error) return { success: false, error: 'Não foi possível aceitar o convite.' };
        return { success: true };
    }
}
