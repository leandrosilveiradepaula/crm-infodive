import { z } from 'zod';
import { dashboardArgsSchema, dashboardPeriodSchema, type DashboardPeriod } from '../contracts/dashboard';
import { requireSessionContext } from '../lib/auth-server';
import { requireRequestActor } from '../lib/request-actor';
import { createDashboardService, DashboardService } from '../services/DashboardService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

const dashboard = createDashboardService();

export async function getDashboardWorkspace(period: DashboardPeriod) {
    return dashboard.workspace(await requireRequestActor(), dashboardPeriodSchema.parse(period));
}

async function searchGlobal(query: string) {
    const { userId, organizationId } = await requireSessionContext();
    return DashboardService.searchGlobal(userId, organizationId, query);
}

export const handleDashboardApi = createDomainRpcHandler('dashboard', {
    getDashboardWorkspace: declareRpcOperation({ kind: 'read', schema: dashboardArgsSchema, handler: getDashboardWorkspace }),
    searchGlobal: declareRpcOperation({ kind: 'read', schema: z.tuple([z.string()]), handler: searchGlobal }),
});
