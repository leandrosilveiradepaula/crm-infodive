import { getAdminDb } from '../lib/supabase/context';
import { logOperationalError } from '../lib/operational-telemetry';

export async function fetchPublicRoomData(token: string) {
    // Public route protected by access_token; uses the dedicated token-scoped RPC
    // and never leaks raw database errors to unauthenticated callers.
    const supabase = getAdminDb();
    try {
        const { data, error } = await supabase.rpc('get_deal_room_by_token', {
            token_input: token,
        });

        if (error) {
            logOperationalError('actions.dealroom.public_fetch.rpc', error);
            return {
                success: false as const,
                error: 'Não foi possível recuperar os dados da sala.',
            };
        }

        return { success: true as const, data };
    } catch (error: unknown) {
        logOperationalError('actions.dealroom.public_fetch', error);
        return {
            success: false as const,
            error: 'Erro interno ao recuperar dados da sala.',
        };
    }
}
