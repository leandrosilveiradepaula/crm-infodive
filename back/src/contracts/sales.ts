import type { Profile } from './profile';
import type { SalesAlert } from './sales-alerts';

export type OrderStatus =
    | 'pedido_gerado'
    | 'nf_emitida'
    | 'entregue'
    | 'cliente_pagou'
    | 'distribuidor_pagou'
    | 'comissao_paga';

export type OrderBillingEntity = 'infodive' | 'distributor';

export type CommissionStatus = 'pending' | 'paid';

export interface SalesOrderItem {
    id: string;
    sales_order_id: string;
    product_sku?: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    cost: number;
    margin: number;
    external_id?: string;
}

export interface SalesOrderInstallment {
    id: string;
    sales_order_id: string;
    organization_id: string;
    amount: number;
    due_date: string;
    status: 'pending' | 'paid' | 'cancelled' | 'overdue';
    created_at: string;
    updated_at: string;
}

export interface SalesOrder {
    id: string;
    deal_id: string;
    distributor_id?: string;
    distributor_branch_id?: string;
    status: OrderStatus;
    tax_invoice_number?: string;
    billing_entity?: 'infodive' | 'distributor';
    payment_status?: 'pending' | 'paid' | 'partial';
    commission_status?: CommissionStatus;
    total_value: number;
    invoice_url?: string;
    billed_at?: string;
    shipped_at?: string;
    delivered_at?: string;
    created_at: string;
    updated_at: string;
    created_by: string;
    alerts?: SalesAlert[];
    items?: SalesOrderItem[];
    installments?: SalesOrderInstallment[];
    commissions?: Array<Record<string, unknown>>;
    deal?: {
        title: string;
        customer?: {
            name: string;
        };
    };
    user?: {
        name: string;
        commission_rules?: Profile['commission_rules'] | null;
    };
}
