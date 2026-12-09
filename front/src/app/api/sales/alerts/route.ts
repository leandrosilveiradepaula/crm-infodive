import { observeApi, logOperationalError } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@crm/back/lib/supabase/admin';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { readCommercialScope, readScopedOrderRows } from '@crm/back/lib/commercial-read-scope';

interface SalesAlert {
    id: string;
    orderId: string;
    customer?: string;
    title?: string;
    type: 'faturamento_atrasado' | 'entrega_pendente' | 'pagamento_atrasado' | 'inatividade';
    severity: 'low' | 'medium' | 'high';
    message: string;
    days: number;
}

interface ScopedInstallment {
    status: string;
    due_date: string;
}

async function handleGET() {
    try {
        const ctx = await requireSessionContext();
        const db = createAdminClient();
        const scope=await readCommercialScope(db,ctx);
        const orders=await readScopedOrderRows(db,scope,{activeOnly:true});

        const now = new Date();
        const alerts: SalesAlert[] = [];

        orders.forEach(order => {
            const updatedAt = order.updated_at ? new Date(order.updated_at) : new Date(order.created_at);
            const daysSinceUpdate = Math.floor((now.getTime() - updatedAt.getTime()) / (1000 * 60 * 60 * 24));

            // Rule 1: Stuck in 'pedido_gerado' (Missing Invoice)
            if (order.status === 'pedido_gerado' && daysSinceUpdate >= 3) {
                alerts.push({
                    id: `stuck-inv-${order.id}`,
                    orderId: order.id,
                    customer: order.deal?.customer?.name,
                    title: order.deal?.title,
                    type: 'faturamento_atrasado',
                    severity: daysSinceUpdate > 7 ? 'high' : 'medium',
                    message: `Pedido aguardando nota fiscal há ${daysSinceUpdate} dias.`,
                    days: daysSinceUpdate
                });
            }

            // Rule 2: Stuck in 'nf_emitida' (Missing Shipment/Delivery)
            if (order.status === 'nf_emitida' && daysSinceUpdate >= 5) {
                alerts.push({
                    id: `stuck-ship-${order.id}`,
                    orderId: order.id,
                    customer: order.deal?.customer?.name,
                    title: order.deal?.title,
                    type: 'entrega_pendente',
                    severity: 'medium',
                    message: `NF emitida há ${daysSinceUpdate} dias, mas sem confirmação de entrega.`,
                    days: daysSinceUpdate
                });
            }

            // Rule 3: Overdue Installments
            const hasOverdue = order.installments?.some((i: ScopedInstallment) => ['pending','overdue'].includes(i.status) && new Date(i.due_date) < now);
            if (hasOverdue) {
                const isDistributor = order.billing_entity === 'distributor';
                alerts.push({
                    id: `overdue-${order.id}`,
                    orderId: order.id,
                    customer: order.deal?.customer?.name,
                    title: order.deal?.title,
                    type: 'pagamento_atrasado',
                    severity: 'high',
                    message: isDistributor 
                        ? 'Parcela vencida com o Distribuidor. Verifique se o cliente já enviou o comprovante para liberação.'
                        : 'Parcela vencida com a Infodive. Realize a cobrança direta ou verifique o extrato.',
                    days: 0 // Not applicable here
                });
            }

            // Rule 4: Total Inactivity
            if (daysSinceUpdate >= 10) {
                 alerts.push({
                    id: `stale-${order.id}`,
                    orderId: order.id,
                    customer: order.deal?.customer?.name,
                    title: order.deal?.title,
                    type: 'inatividade',
                    severity: 'low',
                    message: `Nenhuma atualização neste pedido há ${daysSinceUpdate} dias.`,
                    days: daysSinceUpdate
                });
            }
        });

        return NextResponse.json({ success: true, alerts });

    } catch (error) {
        logOperationalError('api.sales.alerts.get', error);
        return NextResponse.json({ success: false, error: 'Não foi possível carregar os alertas de vendas.' }, { status: 500 });
    }
}

export async function GET(req: NextRequest) {
    return runWithNextContext(() => observeApi('sales.alerts.read', () => handleGET()), req);
}
