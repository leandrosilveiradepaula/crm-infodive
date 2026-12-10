import { z } from 'zod';

export const getSalesAlertsArgsSchema = z.tuple([]);
export const getSalesOrdersArgsSchema = z.tuple([z.uuid().optional()]);

export interface SalesAlert {
    id: string;
    orderId: string;
    customer?: string;
    title?: string;
    type: 'faturamento_atrasado' | 'entrega_pendente' | 'pagamento_atrasado' | 'inatividade';
    severity: 'low' | 'medium' | 'high';
    message: string;
    days: number;
}

/** Only the facts needed by FR-24; no persistence or session context. */
export interface SalesAlertOrderInput {
    readonly id: string;
    readonly status: string;
    readonly created_at: string;
    readonly updated_at?: string | null;
    readonly billing_entity?: string | null;
    readonly installments?: readonly { readonly status: string; readonly due_date: string }[];
    readonly deal?: {
        readonly title?: string;
        readonly customer?: { readonly name?: string } | null;
    } | null;
}
