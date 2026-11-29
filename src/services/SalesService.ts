import { createAdminClient } from '@/lib/supabase/admin';
import type { SalesOrder, SalesOrderItem } from '@/hooks/useSalesOrders';
import type { DealProduct } from '@/types/deal';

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

    static async createSalesOrder(organizationId: string, order: Partial<SalesOrder>, items: Partial<SalesOrderItem>[], userId: string) {
        const supabase = createAdminClient();
        const orderFields = new Set(['deal_id', 'distributor_id', 'distributor_branch_id', 'status', 'billing_entity', 'total_value']);
        const itemFields = new Set(['product_sku', 'product_name', 'quantity', 'unit_price', 'cost', 'margin', 'external_id']);
        if (!order || typeof order !== 'object' || Object.keys(order).some(k => !orderFields.has(k)) ||
            !order.deal_id || (order.status !== undefined && order.status !== 'pedido_gerado') ||
            (order.billing_entity !== undefined && !['infodive','distributor'].includes(order.billing_entity)) ||
            order.total_value == null || !Number.isFinite(Number(order.total_value)) || Number(order.total_value) < 0 ||
            !Array.isArray(items) || !items.length || items.some(item => !item || typeof item !== 'object' ||
                Object.keys(item).some(k => !itemFields.has(k)) ||
                typeof item.product_name !== 'string' || !item.product_name.trim() ||
                item.quantity == null || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 ||
                item.unit_price == null || !Number.isFinite(Number(item.unit_price)) || Number(item.unit_price) < 0)) {
            throw new Error('Dados do pedido ou itens inválidos.');
        }
        const { data: deal, error: dealError } = await supabase.from('deals')
            .select('id, owner_id').eq('id', order.deal_id).eq('organization_id', organizationId).single();
        const { data: actor, error: actorError } = await supabase.from('profiles')
            .select('role,status').eq('id', userId).eq('organization_id', organizationId).single();
        if (dealError || !deal || actorError || actor?.status !== 'active' ||
            !['admin','manager','vendedor'].includes(actor.role) ||
            (actor.role === 'vendedor' && deal.owner_id !== userId)) throw new Error('Oportunidade indisponível ou acesso negado.');
        if (order.distributor_id) {
            const { data, error } = await supabase.from('accounts').select('id')
                .eq('id', order.distributor_id).eq('organization_id', organizationId).single();
            if (error || !data) throw new Error('Distribuidor indisponível.');
        }
        if (order.distributor_branch_id) {
            if (!order.distributor_id) throw new Error('Filial sem distribuidor.');
            const { data, error } = await supabase.from('account_branches').select('id')
                .eq('id', order.distributor_branch_id).eq('organization_id', organizationId).eq('account_id', order.distributor_id).single();
            if (error || !data) throw new Error('Filial indisponível.');
        }

        // 1. Create Order
        const { data: orderData, error: orderError } = await supabase
            .from('sales_orders')
            .insert([{
                ...order,
                organization_id: organizationId,
                created_by: userId,
                status: 'pedido_gerado'
            }])
            .select()
            .single();

        if (orderError || !orderData?.id) throw new Error('Não foi possível salvar os dados de vendas.');

        // 2. Create Items
        if (items && items.length > 0) {
            const itemsToInsert = items.map(item => ({
                ...item,
                sales_order_id: orderData.id,
                organization_id: organizationId
            }));

            const { error: itemsError } = await supabase
                .from('sales_order_items')
                .insert(itemsToInsert);

            if (itemsError) throw new Error('Pedido criado sem confirmação dos itens. Revise o registro antes de repetir.');
        }

        return orderData;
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
    static async convertDealToSalesOrders(userId: string, organizationId: string, dealId: string) {
        const supabase = createAdminClient();

        // 1. Fetch deal and its products
        const { data: deal, error: dealError } = await supabase
            .from('deals')
            .select('*, deal_products(*)')
            .eq('id', dealId)
            .eq('organization_id', organizationId)
            .single();

        if (dealError || !deal) throw new Error('Negócio não encontrado ou acesso negado.');

        const products = deal.deal_products || [];
        if (products.length === 0) throw new Error('A oportunidade não possui produtos para gerar pedidos.');
        // The salesperson may close only an owned opportunity; use the current
        // authoritative profile role, never the legacy roles[] array.
        const { data: actor, error: actorError } = await supabase.from('profiles')
            .select('role,status').eq('id', userId).eq('organization_id', organizationId).single();
        if (actorError || actor?.status !== 'active' ||
            !['admin', 'manager', 'vendedor'].includes(actor.role) ||
            (actor.role === 'vendedor' && deal.owner_id !== userId)) {
            throw new Error('Acesso negado ao fechamento da oportunidade.');
        }
        const { data: existing, error: existingError } = await supabase.from('sales_orders')
            .select('id').eq('organization_id', organizationId).eq('deal_id', dealId).limit(1);
        if (existingError || !Array.isArray(existing)) throw new Error('Não foi possível verificar pedidos existentes.');
        if (existing.length) throw new Error('Já existem pedidos para esta oportunidade. Revise-os antes de repetir o fechamento.');
        if (products.some((p: DealProduct) => p.organization_id !== organizationId ||
            typeof p.name !== 'string' || !p.name.trim() ||
            p.quantity == null || !Number.isFinite(Number(p.quantity)) || Number(p.quantity) <= 0 ||
            p.unit_price == null || !Number.isFinite(Number(p.unit_price)) || Number(p.unit_price) < 0)) {
            throw new Error('Produtos com quantidade, preço ou vínculo inválido.');
        }
        const distributorIds = [...new Set<string>(products.map((p: DealProduct) => p.distributor_id).filter((id: unknown): id is string => typeof id === 'string' && id.length > 0))];
        if (distributorIds.length) {
            const { data: distributors, error: distributorError } = await supabase.from('accounts')
                .select('id').eq('organization_id', organizationId).in('id', distributorIds);
            if (distributorError || !distributors || distributors.length !== distributorIds.length) {
                throw new Error('Distribuidor indisponível ou de outra organização.');
            }
        }

        // 2. Group products by distributor_id
        const groups: Record<string, DealProduct[]> = {};
        products.forEach((p: DealProduct) => {
            const distId = p.distributor_id || 'none';
            if (!groups[distId]) groups[distId] = [];
            groups[distId].push(p);
        });

        const results = [];

        // 3. Create a Sales Order for each group
        for (const [distId, groupItems] of Object.entries(groups)) {
            const totalValue = groupItems.reduce((sum, item: any) => sum + (item.unit_price * item.quantity), 0);
            const billingEntity = deal.billing_type === 'direct' ? 'infodive' : 'distributor';

            // Create Order
            const { data: order, error: orderError } = await supabase
                .from('sales_orders')
                .insert([{
                    deal_id: deal.id,
                    organization_id: organizationId,
                    distributor_id: distId === 'none' ? null : distId,
                    status: 'pedido_gerado',
                    billing_entity: billingEntity,
                    total_value: totalValue,
                    created_by: userId
                }])
                .select()
                .single();

            if (orderError || !order?.id) {
                throw new Error('Fechamento interrompido na criação de pedidos. Revise os pedidos já gerados antes de repetir.');
            }

            // Create Items
            const itemsToInsert = groupItems.map(item => ({
                sales_order_id: order.id,
                organization_id: organizationId,
                product_sku: item.sku,
                product_name: item.name,
                quantity: item.quantity,
                unit_price: item.unit_price,
                cost: item.cost,
                margin: item.margin,
                external_id: item.external_id
            }));

            const { error: itemsError } = await supabase
                .from('sales_order_items')
                .insert(itemsToInsert);

            if (itemsError) {
                throw new Error('Fechamento interrompido na gravação dos itens. Revise os pedidos já gerados antes de repetir.');
            }

            results.push(order);
        }

        return { success: true, orders: results };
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
