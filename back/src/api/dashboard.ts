import { z } from 'zod';
import { dashboardArgsSchema, dashboardPeriodSchema, type DashboardPeriod } from '../contracts/dashboard';
import { requireRequestActor } from '../lib/request-actor';
import { createDashboardService } from '../services/DashboardService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

const dashboard = createDashboardService();

export async function getDashboardWorkspace(period: DashboardPeriod) {
    return dashboard.workspace(await requireRequestActor(), dashboardPeriodSchema.parse(period));
}

async function searchGlobal(query: string) {
    return dashboard.searchGlobal(await requireRequestActor(), query);
}

export const handleDashboardApi = createDomainRpcHandler('dashboard', {
    getDashboardWorkspace: declareRpcOperation({ kind: 'read', schema: dashboardArgsSchema, handler: getDashboardWorkspace }),
    searchGlobal: declareRpcOperation({ kind: 'read', schema: z.tuple([z.string()]), handler: searchGlobal }),
});
