import { createAdminClient } from '../lib/supabase/admin';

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

}
