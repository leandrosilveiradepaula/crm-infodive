import { getAdminDb } from '../lib/supabase/context';
import { requireSessionContext } from '../lib/auth-server';
import { logOperationalError } from '../lib/operational-telemetry';
import type { DealRoom } from '../contracts/deal-room';

export type { DealRoom };
export { fetchPublicRoomData } from './PublicDealRoomService';

export async function getOrCreateDealRoom(dealId: string) {
    const { organizationId } = await requireSessionContext();
    const supabase = getAdminDb();

    try {
        const { data: existing, error: fetchError } = await supabase
            .from('deal_rooms')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .maybeSingle();

        if (fetchError) {
            logOperationalError('actions.dealroom.get_or_create.read', fetchError);
            return {
                success: false as const,
                error: 'Não foi possível consultar a sala da oportunidade.',
            };
        }

        if (existing) {
            return { success: true as const, data: existing as DealRoom };
        }

        const { data: newRoom, error: createError } = await supabase
            .from('deal_rooms')
            .insert([{ deal_id: dealId, organization_id: organizationId }])
            .select()
            .single();

        if (createError || !newRoom) {
            logOperationalError('actions.dealroom.get_or_create.create', createError);
            return {
                success: false as const,
                error: 'Não foi possível criar a sala da oportunidade.',
            };
        }

        return { success: true as const, data: newRoom as DealRoom };
    } catch (error: unknown) {
        logOperationalError('actions.dealroom.get_or_create', error);
        return {
            success: false as const,
            error: 'Não foi possível acessar a sala da oportunidade.',
        };
    }
}
