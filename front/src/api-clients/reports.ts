import type { ReportingDeal } from '@crm/back/contracts/analytics';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/reports';

export async function getDealsForReports(): Promise<ReportingDeal[]> {
    return callDomainApi<ReportingDeal[]>(ENDPOINT, 'getDealsForReports', []);
}
