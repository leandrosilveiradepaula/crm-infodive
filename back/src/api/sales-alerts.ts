import { requireSessionContext } from '../lib/auth-server';
import { logOperationalError } from '../lib/operational-telemetry';
import { SalesService } from '../services/SalesService';

export async function getSalesAlerts() {
    const { userId, organizationId } = await requireSessionContext();
    return SalesService.getSalesAlerts(userId, organizationId);
}

/** Story 8.1 removes this legacy response adapter when orders are ported. */
export async function handleLegacySalesAlertsGet(): Promise<Response> {
    try {
        return Response.json({ success: true, alerts: await getSalesAlerts() }, {
            headers: { 'Cache-Control': 'private, no-store' },
        });
    } catch (error) {
        logOperationalError('api.sales.alerts.get', error);
        return Response.json({ success: false, error: 'Não foi possível carregar os alertas de vendas.' }, { status: 500 });
    }
}
