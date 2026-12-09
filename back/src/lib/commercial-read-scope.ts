import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthorizedSessionContext } from './auth-server';
import { isKnownRole, permissionScope } from '../domain/permission-matrix';
import { CrmApiError } from '../contracts/api-rpc';

export type CommercialReadScope = AuthorizedSessionContext & { viewAll: boolean };

export interface ScopedOrderItemRow {
    id: string;
    organization_id: string;
    sales_order_id: string;
    product_sku?: string | null;
    product_name?: string;
    quantity?: number;
    unit_price?: number;
    cost?: number;
    margin?: number;
    external_id?: string | null;
    [key: string]: unknown;
}

export interface ScopedOrderInstallmentRow {
    id: string;
    organization_id: string;
    sales_order_id: string;
    amount?: number;
    due_date: string;
    status: string;
    created_at?: string;
    updated_at?: string;
    [key: string]: unknown;
}

export interface ScopedOrderRow {
    id: string;
    organization_id: string;
    deal_id: string | null;
    status: string;
    total_value: number;
    billing_entity?: string | null;
    created_by: string;
    created_at: string;
    updated_at?: string | null;
    invoice_url?: string | null;
    items: ScopedOrderItemRow[];
    installments: ScopedOrderInstallmentRow[];
    deal?: {
        id: string;
        organization_id: string;
        owner_id?: string | null;
        title?: string;
        account_id?: string | null;
        commission_deduction?: number | null;
        customer?: {
            id: string;
            organization_id: string;
            name?: string;
        } | null;
    } | null;
    [key: string]: unknown;
}

/** Use the current trusted active profile, never a caller-supplied role. */
export async function readCommercialScope(db: SupabaseClient, ctx: AuthorizedSessionContext): Promise<CommercialReadScope> {
    const { data, error } = await db.from('profiles').select('role,status,organization_id')
        .eq('id',ctx.userId).eq('organization_id',ctx.organizationId).maybeSingle();
    if (error || !data || data.status !== 'active' || data.organization_id !== ctx.organizationId ||
        !isKnownRole(data.role)) {
        throw new CrmApiError('CRM_FORBIDDEN', 'Perfil comercial indisponível.');
    }
    return { ...ctx, viewAll: permissionScope(data.role, 'orders:read') === 'all' };
}

/** A PostgREST cap can be smaller than the requested limit. Never present a
 * silently truncated commercial list as a complete total. */
export function requireCompleteCommercialRows<T>(data: T[] | null, count: number | null, error: unknown): T[] {
    if (error || !Array.isArray(data) || count !== data.length || data.length > 1000) {
        throw new Error('Consulta comercial indisponível ou acima do limite. Não foi possível confirmar a lista completa.');
    }
    return data;
}

type OrderFilter = {dealId?:string; orderId?:string; invoicePath?:string; activeOnly?:boolean};

/** Inner join for owners; managers retain genuine unlinked orders.
 * Check linked tenant/owner and every nested row before returning records. */
export async function readScopedOrderRows(db: SupabaseClient, scope: CommercialReadScope, filter: OrderFilter = {}): Promise<ScopedOrderRow[]> {
    const relationship = scope.viewAll ? 'deals' : 'deals!inner';
    let query = db.from('sales_orders').select(
        '*,items:sales_order_items(*),installments:sales_order_installments(*),deal:' +
        relationship + '(id,organization_id,owner_id,title,account_id,commission_deduction,customer:accounts!deals_account_id_fkey(id,organization_id,name))',
        {count:'exact'}
    ).eq('organization_id',scope.organizationId).eq('deal.organization_id',scope.organizationId);
    if (!scope.viewAll) query = query.eq('deal.owner_id',scope.userId);
    if (filter.dealId !== undefined) query = query.eq('deal_id',filter.dealId);
    if (filter.orderId !== undefined) query = query.eq('id',filter.orderId);
    if (filter.invoicePath !== undefined) query = query.eq('invoice_url',filter.invoicePath);
    if (filter.activeOnly) query = query.neq('status','comissao_paga');
    const {data,count,error} = await query.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1000);
    const rows = requireCompleteCommercialRows(data as ScopedOrderRow[] | null,count,error);
    const ids = new Set<string>();
    for (const row of rows) {
        const deal = row?.deal;
        if (!row || typeof row.id !== 'string' || ids.has(row.id) || row.organization_id !== scope.organizationId ||
            (!deal && (row.deal_id != null || !scope.viewAll)) ||
            (deal && (deal.id !== row.deal_id || deal.organization_id !== scope.organizationId ||
                (!scope.viewAll && deal.owner_id !== scope.userId) ||
                (deal.customer && (deal.customer.id !== deal.account_id || deal.customer.organization_id !== scope.organizationId)) ||
                (deal.account_id != null && !deal.customer))) ||
            !Array.isArray(row.items) || !Array.isArray(row.installments) ||
            [...row.items,...row.installments].some(child=>!child || child.organization_id!==scope.organizationId || child.sales_order_id!==row.id)) {
            throw new Error('Vínculos comerciais inconsistentes. Nenhum registro retornado.');
        }
        ids.add(row.id);
    }
    return rows;
}
