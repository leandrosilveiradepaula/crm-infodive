import { createAdminClient } from '../lib/supabase/admin';
import { requireSessionContext } from '../lib/auth-server';
import { logOperationalError } from '../lib/operational-telemetry';
import type { DealRoom } from '../contracts/deal-room';

export type { DealRoom };

export async function getOrCreateDealRoom(dealId: string) {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();

    try {
        const { data: existing } = await supabase
            .from('deal_rooms')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .single();

        if (existing) {
            return { success: true as const, data: existing as DealRoom };
        }

        const { data: newRoom, error: createError } = await supabase
            .from('deal_rooms')
            .insert([{ deal_id: dealId, organization_id: organizationId }])
            .select()
            .single();

        if (createError) throw createError;
        return { success: true as const, data: newRoom as DealRoom };
    } catch (error: unknown) {
        const dealRoomError = error as { message?: string };
        logOperationalError('actions.dealroom.get_or_create', error);
        return { success: false as const, error: dealRoomError.message };
    }
}

export async function fetchPublicRoomData(token: string) {
    // We use Admin Client here because this is a public route protected by access_token.
    // Standard anon client might fail due to RLS or session context in server rendering.
    const supabase = createAdminClient();
    try {
        const { data, error } = await supabase.rpc('get_deal_room_by_token', {
            token_input: token,
        });

        if (error) {
            logOperationalError('actions.dealroom.public_fetch.rpc', error);
            throw error;
        }

        return { success: true as const, data };
    } catch (error: unknown) {
        const publicRoomError = error as { message?: string };
        logOperationalError('actions.dealroom.public_fetch', error);
        return {
            success: false as const,
            error: publicRoomError.message || 'Erro interno ao recuperar dados da sala',
        };
    }
}
