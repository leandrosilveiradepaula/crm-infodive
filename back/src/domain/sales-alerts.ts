import { DEFAULT_ALERT_THRESHOLDS, type AlertThresholds } from '../contracts/alert-thresholds';
import type { SalesAlert, SalesAlertOrderInput } from '../contracts/sales-alerts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** FR-24, characterized in Story 1.3: elapsed whole 24h periods, not calendar
 * days. An overdue installment uses a strict instant comparison. */
export function calculateSalesAlerts(
    orders: readonly SalesAlertOrderInput[],
    now: Date,
    thresholds: AlertThresholds = DEFAULT_ALERT_THRESHOLDS,
): SalesAlert[] {
    const nowMs = now.getTime();
    return orders.flatMap((order) => {
        const updatedAt = new Date(order.updated_at || order.created_at).getTime();
        const days = Math.floor((nowMs - updatedAt) / DAY_MS);
        const alerts: SalesAlert[] = [];
        const context = { orderId: order.id, customer: order.deal?.customer?.name, title: order.deal?.title };

        if (order.status === 'pedido_gerado' && days >= thresholds.order_invoice_alert_days) {
            alerts.push({
                ...context, id: `stuck-inv-${order.id}`, type: 'faturamento_atrasado',
                severity: days > thresholds.order_invoice_high_alert_days ? 'high' : 'medium',
                message: `Pedido aguardando nota fiscal há ${days} dias.`, days,
            });
        }
        if (order.status === 'nf_emitida' && days >= thresholds.order_delivery_alert_days) {
            alerts.push({
                ...context, id: `stuck-ship-${order.id}`, type: 'entrega_pendente', severity: 'medium',
                message: `NF emitida há ${days} dias, mas sem confirmação de entrega.`, days,
            });
        }
        if (order.installments?.some((installment) =>
            ['pending', 'overdue', 'partial'].includes(installment.status) && new Date(installment.due_date).getTime() < nowMs)) {
            alerts.push({
                ...context, id: `overdue-${order.id}`, type: 'pagamento_atrasado', severity: 'high',
                message: order.billing_entity === 'distributor'
                    ? 'Parcela vencida com o Distribuidor. Verifique se o cliente já enviou o comprovante para liberação.'
                    : 'Parcela vencida com a Infodive. Realize a cobrança direta ou verifique o extrato.',
                days: 0,
            });
        }
        if (days >= thresholds.order_inactivity_alert_days) {
            alerts.push({
                ...context, id: `stale-${order.id}`, type: 'inatividade', severity: 'low',
                message: `Nenhuma atualização neste pedido há ${days} dias.`, days,
            });
        }
        return alerts;
    });
}
