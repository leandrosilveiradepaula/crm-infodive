import { DashboardService } from '../services/DashboardService';
import { createActivityService } from "../services/ActivityService";
import { requireRequestActor } from "../lib/request-actor";
import { roleAllowsPermission } from "../domain/permission-matrix";
import { activityDropdownArgsSchema } from "../contracts/activity";
import { requireSessionContext } from '../lib/auth-server';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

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
    const actor = await requireRequestActor();
    if (!roleAllowsPermission(actor.role, "activities:read")) return [];
    const tasks = await createActivityService().list(actor, { upcoming: true });
    return tasks.map(({ id, title, dueDate, priority, status }) => ({ id, title, dueDate: dueDate ?? null, priority, status }));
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
    getUpcomingTasks: declareRpcOperation({ kind: "read", schema: activityDropdownArgsSchema, handler: getUpcomingTasks }),
    searchGlobal,
});
