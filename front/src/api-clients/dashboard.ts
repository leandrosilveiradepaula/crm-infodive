import { DASHBOARD_CSV_FILENAME, type DashboardPeriod, type GlobalSearchResult } from '@crm/back/contracts/dashboard';
import { downloadFile } from './file-download';
import { callDomainApi } from "./rpc-client";

const ENDPOINT = "/api/crm/dashboard";

export type { GlobalSearchResult } from '@crm/back/contracts/dashboard';

export async function searchGlobal(query: string): Promise<GlobalSearchResult> {
    return callDomainApi<GlobalSearchResult>(ENDPOINT, 'searchGlobal', [query]);
}

export function exportDashboardCsv(period: DashboardPeriod) {
    return downloadFile(`${ENDPOINT}/export`, period, DASHBOARD_CSV_FILENAME, 'Não foi possível exportar o CSV.');
}
