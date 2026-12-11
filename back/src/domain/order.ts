import { CrmApiError } from '../contracts/api-rpc';
import { MAX_OPPORTUNITY_CENTS } from '../contracts/opportunity-item';
import { ORDER_STATUS_LABELS, type OrderStatus } from '../contracts/order';

/**
 * FR-20 (13.8): the Pedido moves one step at a time, in order, and never back.
 * 'comissao_paga' is absent on purpose: only the commission payment sets it (Story 9.3).
 */
const NEXT_ORDER_STATUS: Readonly<Partial<Record<OrderStatus, OrderStatus>>> = {
    pedido_gerado: 'nf_emitida',
    nf_emitida: 'entregue',
    entregue: 'cliente_pagou',
    cliente_pagou: 'distribuidor_pagou',
};

/** The only status the Pedido can take from `from`; empty when no step is left. */
export function nextOrderStatuses(from: OrderStatus): OrderStatus[] {
    const next = NEXT_ORDER_STATUS[from];
    return next ? [next] : [];
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
    return nextOrderStatuses(from).includes(to);
}

/** Why a change is refused, naming the step the Pedido is waiting for. */
export function orderStepRefusal(from: OrderStatus): string {
    const [next] = nextOrderStatuses(from);
    return next
        ? `Avance uma etapa por vez: a próxima etapa é "${ORDER_STATUS_LABELS[next]}".`
        : `O Pedido não tem etapa seguinte a "${ORDER_STATUS_LABELS[from]}".`;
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
