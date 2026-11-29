import { createAdminClient } from '@/lib/supabase/admin';
import type { SalesOrder, SalesOrderItem } from '@/hooks/useSalesOrders';
import { commercialRpcError } from '@/lib/commercial-rpc-errors';

export class SalesService {
    static async getSalesOrders(organizationId: string, dealId?: string): Promise<SalesOrder[]> {
        const supabase = createAdminClient();
        let query = supabase
            .from('sales_orders')
            .select(`
                *,
                items:sales_order_items(*),
                installments:sales_order_installments(*),
                deal:deals(title, commission_deduction, owner_id, customer:accounts!deals_account_id_fkey(name))
            `)
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        if (dealId) {
            query = query.eq('deal_id', dealId);
        }

        const { data, error } = await query;
        if (error) throw new Error('Não foi possível carregar os dados de vendas.');

        // Fetch profiles for the users (either via created_by or deal's owner_id)
        let profilesMap: Record<string, { full_name: string; commission_rules: any }> = {};
        if (data && data.length > 0) {
            const userIds = new Set<string>();
            data.forEach(order => {
                if (order.created_by) userIds.add(order.created_by);
                if (order.deal?.owner_id) userIds.add(order.deal.owner_id);
            });

            if (userIds.size > 0) {
                const { data: profiles } = await supabase
                    .from('profiles')
                    .select('id, full_name, commission_rules')
                    .in('id', Array.from(userIds))
                    .eq('organization_id', organizationId);
                
                if (profiles) {
                    profilesMap = (profiles as any[]).reduce((acc, p) => {
                        acc[p.id] = p;
                        return acc;
                    }, {} as Record<string, any>);
                }
            }
        }

        // Map the user into the order
        const mappedData = (data || []).map(order => {
            const userId = order.created_by || order.deal?.owner_id;
            const profile = userId ? profilesMap[userId] : null;
            
            return {
                ...order,
                user: {
                    name: profile?.full_name || 'Vendedor',
                    commission_rules: profile?.commission_rules || null
                }
            };
        });

        return mappedData as SalesOrder[];
    }

    static async createSalesOrder(organizationId: string, order: Partial<SalesOrder>, items: Partial<SalesOrderItem>[], userId: string, requestId: string = crypto.randomUUID()) {
        const { data, error } = await createAdminClient().rpc('crm_create_order_atomic', {
            p_org: organizationId, p_actor: userId, p_request: requestId, p_order: order, p_items: items,
        });
        if (error || !data?.id) throw new Error(commercialRpcError(error, 'Pedido não confirmado. Reutilize a mesma solicitação ao repetir.'));
        return data as SalesOrder;
    }

    static async updateSalesOrder(organizationId: string, id: string, updates: Partial<SalesOrder>) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('sales_orders')
            .update(updates)
            .eq('id', id)
            .eq('organization_id', organizationId)
            .select()
            .single();

        if (error) throw new Error('Não foi possível atualizar os dados de vendas.');
        return data;
    }

    static async deleteSalesOrder(organizationId: string, id: string) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('sales_orders')
            .delete()
            .eq('id', id)
            .eq('organization_id', organizationId)
            .select('id').single();

        if (error || !data) throw new Error('Não foi possível excluir os dados de vendas.');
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

    static async updateOrderStatus(organizationId: string, orderId: string, updates: Partial<SalesOrder>) {
        return await this.updateSalesOrder(organizationId, orderId, updates);
    }

    static async createInstallments(organizationId: string, orderId: string, installments: { dueDate: string; amount: number }[]) {
        const supabase = createAdminClient();
        const { data: order, error: orderError } = await supabase.from('sales_orders')
            .select('id').eq('id', orderId).eq('organization_id', organizationId).single();
        if (orderError || !order) throw new Error('Pedido não encontrado.');
        if (!Array.isArray(installments) || installments.some(i => !Number.isFinite(i.amount) || i.amount <= 0)) {
            throw new Error('Parcelas inválidas.');
        }

        const itemsToInsert = installments.map(inst => {
            // Convert DD/MM/YYYY or YYYY-MM-DD to ISO date string or valid Date string for postgres
            let isoDate = inst.dueDate;
            if (isoDate.includes('/')) {
                const parts = isoDate.split('/');
                isoDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }

            return {
                organization_id: organizationId,
                sales_order_id: orderId,
                due_date: isoDate,
                amount: inst.amount,
                status: 'pending'
            };
        });

        const { data, error } = await supabase
            .from('sales_order_installments')
            .insert(itemsToInsert)
            .select();

        if (error) throw new Error('Não foi possível salvar os dados de vendas.');
        return data;
    }

    static async updateInstallmentStatus(organizationId: string, installmentId: string, newStatus: string) {
        if (!['pending', 'paid', 'cancelled', 'overdue'].includes(newStatus)) throw new Error('Status de parcela inválido.');
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('sales_order_installments')
            .update({ status: newStatus })
            .eq('id', installmentId)
            .eq('organization_id', organizationId)
            .select()
            .single();

        if (error) throw new Error('Não foi possível atualizar os dados de vendas.');
        return data;
    }

    static async getAllInstallments(organizationId: string) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('sales_order_installments')
            .select(`
                *,
                sales_order:sales_orders(
                    id,
                    total_value,
                    status,
                    deal:deals(title, customer:accounts!deals_account_id_fkey(name))
                )
            `)
            .eq('organization_id', organizationId)
            .order('due_date', { ascending: true });

        if (error) throw new Error('Não foi possível carregar os dados de vendas.');
        return data;
    }
}
