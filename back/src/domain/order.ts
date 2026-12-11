import { CrmApiError } from '../contracts/api-rpc';
import { MAX_OPPORTUNITY_CENTS } from '../contracts/opportunity-item';
import type { OrderStatus } from '../contracts/order';

/**
 * AD-18. Forward only; skipping ahead is allowed, as crm_update_sales_state allowed it.
 * 'comissao_paga' is absent on purpose: only the commission payment sets it (Story 9.3).
 */
const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
    pedido_gerado: ['nf_emitida', 'entregue', 'cliente_pagou', 'distribuidor_pagou'],
    nf_emitida: ['entregue', 'cliente_pagou', 'distribuidor_pagou'],
    entregue: ['cliente_pagou', 'distribuidor_pagou'],
    cliente_pagou: ['distribuidor_pagou'],
    distribuidor_pagou: [],
    comissao_paga: [],
};

export function nextOrderStatuses(from: OrderStatus): OrderStatus[] {
    return [...ORDER_TRANSITIONS[from]];
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
    return ORDER_TRANSITIONS[from].includes(to);
}

/** An invoice takes a new Order to 'nf_emitida' and never moves a later one back. */
export function orderStatusAfterInvoice(status: OrderStatus): OrderStatus {
    return status === 'pedido_gerado' ? 'nf_emitida' : status;
}

/** Only an Order created outside a closing, with nothing done on it yet, can be deleted. */
export function isDraftOrder(order: { is_manual: boolean; status: OrderStatus }): boolean {
    return order.is_manual && order.status === 'pedido_gerado';
}

/** FR-20: an Order outside a closing is an exception that only the Admin opens. */
export function canCreateManualOrder(role: string): boolean {
    return role === 'admin';
}

export function totalOrderItems(items: readonly { quantity: number; unit_price_cents: number }[]): number {
    const total = items.reduce((sum, item) => sum + BigInt(item.quantity) * BigInt(item.unit_price_cents), BigInt(0));
    if (total > BigInt(MAX_OPPORTUNITY_CENTS)) throw new CrmApiError('CRM_VALIDATION', 'O total do Pedido excede o limite.');
    return Number(total);
}

/** The commission is payable once the customer paid and until it is paid: the distributor pays after the customer. */
export function provesCustomerPaid(status: string | undefined): boolean {
    return status === 'cliente_pagou' || status === 'distribuidor_pagou';
}
