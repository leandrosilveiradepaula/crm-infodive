import { requireSessionContext } from '../lib/auth-server';
import { DashboardService } from '../services/DashboardService';
import { createDomainRpcHandler } from './rpc-handler';

export async function getDealsForReports() {
    const { userId, organizationId } = await requireSessionContext();
    return DashboardService.getReportingDeals(userId, organizationId, true);
}

export const handleReportsApi = createDomainRpcHandler('reports', {
    getDealsForReports,
});
