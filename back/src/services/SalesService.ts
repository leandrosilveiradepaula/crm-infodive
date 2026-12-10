import { createAdminClient } from '../lib/supabase/admin';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { readCommercialScope, readScopedOrderRows } from '../lib/commercial-read-scope';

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

    static async updateInstallmentStatus(organizationId: string, installmentId: string, newStatus: string, userId: string) {
        const { data, error } = await createAdminClient().rpc('crm_update_sales_state', {
            p_org: organizationId, p_actor: userId, p_id: installmentId, p_kind: 'installment', p_updates: { status: newStatus },
        });
        if (error || !data?.id) throw new Error(commercialRpcError(error, 'Não foi possível atualizar a parcela.'));
        return data;
    }

    static async getAllInstallments(userId: string, organizationId: string) {
        const db=createAdminClient();
        const scope=await readCommercialScope(db,{userId,organizationId});
        const rows=await readScopedOrderRows(db,scope);
        return rows.flatMap(order=>order.installments.map((installment)=>({
            ...installment,sales_order:{id:order.id,total_value:order.total_value,status:order.status,deal:order.deal}
        }))).sort((a,b)=>String(a.due_date).localeCompare(String(b.due_date)) || String(a.id).localeCompare(String(b.id)));
    }
}
