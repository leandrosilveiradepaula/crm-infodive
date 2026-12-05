import type { DashboardMetrics, ReportingDeal } from '@crm/back/contracts/analytics';
import type { DashboardRecentDeal } from '@crm/back/contracts/deal';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/dashboard';

export interface DashboardWorkspace {
    deals: ReportingDeal[];
    metrics: DashboardMetrics;
    recentDeals: DashboardRecentDeal[];
}

export interface UpcomingTaskItem {
    id: string;
    title: string;
    dueDate: string | null;
    priority: string | null;
    status: string;
}

export interface GlobalSearchResult {
    deals: Array<{
        id: string;
        title: string;
        company: string;
        stage: string;
        value: number;
    }>;
    customers: Array<{
        id: string;
        name: string;
        segment: string | null;
        status: string | null;
    }>;
}

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
    return callDomainApi<DashboardMetrics>(ENDPOINT, 'getDashboardMetrics', []);
}

export async function getDashboardDeals(): Promise<ReportingDeal[]> {
    return callDomainApi<ReportingDeal[]>(ENDPOINT, 'getDashboardDeals', []);
}

export async function getDashboardWorkspace(): Promise<DashboardWorkspace> {
    return callDomainApi<DashboardWorkspace>(ENDPOINT, 'getDashboardWorkspace', []);
}

export async function getRecentDeals(): Promise<DashboardRecentDeal[]> {
    return callDomainApi<DashboardRecentDeal[]>(ENDPOINT, 'getRecentDeals', []);
}

export async function getUpcomingTasks(): Promise<UpcomingTaskItem[]> {
    return callDomainApi<UpcomingTaskItem[]>(ENDPOINT, 'getUpcomingTasks', []);
}

export async function searchGlobal(query: string): Promise<GlobalSearchResult> {
    return callDomainApi<GlobalSearchResult>(ENDPOINT, 'searchGlobal', [query]);
}
