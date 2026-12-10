import { createAdminClient } from '../lib/supabase/admin';
import type { SalesOrder, SalesOrderItem } from '../contracts/sales';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { readCommercialScope, readScopedOrderRows } from '../lib/commercial-read-scope';
import { calculateSalesAlerts } from '../domain/sales-alerts';
import type { SalesAlert } from '../contracts/sales-alerts';

export class SalesService {
    static async getSalesOrders(userId: string, organizationId: string, dealId?: string, now = new Date()): Promise<SalesOrder[]> {
        const db = createAdminClient();
        const scope = await readCommercialScope(db,{userId,organizationId});
        const rows = await readScopedOrderRows(db,scope,{dealId});
        // The opportunity owner, not the creator of the order, owns the
        // commission context. Non-managers never retrieve other users' rules.
        const ids = [...new Set<string>(
            rows
                .map((o) => o.deal?.owner_id || (scope.viewAll ? o.created_by : null))
                .filter((id): id is string => typeof id === 'string' && id.length > 0)
        )];
        const profiles = new Map<string,{full_name:string | null;commission_rules:unknown}>();
        for(let i=0;i<ids.length;i+=50){
            const batch=ids.slice(i,i+50);
            const {data,error}=await db.from('profiles').select('id,organization_id,full_name,commission_rules')
                .eq('organization_id',organizationId).in('id',batch);
            if(error||!Array.isArray(data)||data.some(row=>row.organization_id!==organizationId||!batch.includes(row.id)))
                throw new Error('Contexto de vendedores indisponível.');
            for(const row of data) profiles.set(row.id,row);
        }
        return rows.map(order=>{
            const profile=profiles.get(order.deal?.owner_id || (scope.viewAll ? order.created_by : ''));
            const alerts = order.status === 'comissao_paga' ? [] : calculateSalesAlerts([order], now);
            return {...order,alerts,user:{name:profile?.full_name || 'Vendedor',commission_rules:profile?.commission_rules ?? null}};
        }) as SalesOrder[];
    }

    static async getSalesAlerts(userId: string, organizationId: string, now = new Date()): Promise<SalesAlert[]> {
        const db = createAdminClient();
        // readCommercialScope consults the current active profile and FR-3 matrix;
        // readScopedOrderRows restricts vendedor to the linked opportunity owner.
        const scope = await readCommercialScope(db, { userId, organizationId });
        const orders = await readScopedOrderRows(db, scope, { activeOnly: true });
        return calculateSalesAlerts(orders, now);
    }

    static async createSalesOrder(organizationId: string, order: Partial<SalesOrder>, items: Partial<SalesOrderItem>[], userId: string, requestId: string = crypto.randomUUID()) {
        const { data, error } = await createAdminClient().rpc('crm_create_order_atomic', {
            p_org: organizationId, p_actor: userId, p_request: requestId, p_order: order, p_items: items,
        });
        if (error || !data?.id) throw new Error(commercialRpcError(error, 'Pedido não confirmado. Reutilize a mesma solicitação ao repetir.'));
        return data as unknown as SalesOrder;
    }

    static async updateSalesOrder(organizationId: string, id: string, updates: Partial<SalesOrder>, userId: string) {
        const { data, error } = await createAdminClient().rpc('crm_update_sales_state', {
            p_org: organizationId, p_actor: userId, p_id: id, p_kind: 'order', p_updates: updates,
        });
        if (error || !data?.id) throw new Error(commercialRpcError(error, 'Não foi possível atualizar o pedido.'));
        return data;
    }

    static async deleteSalesOrder(organizationId: string, id: string, userId: string) {
        const { data, error } = await createAdminClient().rpc('crm_delete_draft_order', {
            p_org: organizationId, p_actor: userId, p_order: id,
        });
        if (error || data?.success !== true || data.id !== id) throw new Error(commercialRpcError(error, 'Exclusão do pedido não confirmada.'));
        return true;
    }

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
        return data as { success: true; orders: SalesOrder[]; won_at: string; replayed: boolean };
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
