import { DashboardService } from '../services/DashboardService';
import { ActivityService } from '../services/ActivityService';
import { requireSessionContext } from '../lib/auth-server';
import { createDomainRpcHandler } from './rpc-handler';

export async function getDashboardMetrics() {
    const { userId, organizationId } = await requireSessionContext();
    return await DashboardService.getDashboardMetrics(userId, organizationId);
}

export async function getDashboardDeals() {
    const { userId, organizationId } = await requireSessionContext();
    return DashboardService.getReportingDeals(userId, organizationId);
}

export async function getDashboardWorkspace() {
    const { userId, organizationId } = await requireSessionContext();
    return DashboardService.getWorkspace(userId, organizationId);
}

export async function getRecentDeals() {
    const { userId, organizationId } = await requireSessionContext();
    return await DashboardService.getRecentDeals(userId, organizationId);
}

export async function getUpcomingTasks() {
    const { userId, organizationId } = await requireSessionContext();
    return await ActivityService.getUpcomingTasks(userId, organizationId);
}

export async function searchGlobal(query: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DashboardService.searchGlobal(userId, organizationId, query);
}

export const handleDashboardApi = createDomainRpcHandler('dashboard', {
    getDashboardMetrics,
    getDashboardDeals,
    getDashboardWorkspace,
    getRecentDeals,
    getUpcomingTasks,
    searchGlobal,
});
