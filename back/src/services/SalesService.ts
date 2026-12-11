import { createAdminClient } from '../lib/supabase/admin';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

export class SalesService {
    /**
     * Converts a Won Deal into one or more Sales Orders, 
     * grouped by distributor.
     */
    static async convertDealToSalesOrders(userId: string, organizationId: string, dealId: string, evidenceId: string) {
        const { data, error } = await createAdminClient().rpc('crm_close_deal_atomic', {
            p_org: organizationId, p_actor: userId, p_deal: dealId, p_evidence: evidenceId,
        });
        if (error || data?.success !== true || !Array.isArray(data.orders) || !data.orders.length || !data.won_at) {
            throw new Error(commercialRpcError(error, 'Fechamento não confirmado. Recarregue a oportunidade antes de repetir.'));
        }
        return data as { success: true; orders: { id: string }[]; won_at: string; replayed: boolean };
    }
}
