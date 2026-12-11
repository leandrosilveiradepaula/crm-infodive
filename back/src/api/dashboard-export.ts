import { CrmApiError } from '../contracts/api-rpc';
import { DASHBOARD_CSV_FILENAME, dashboardPeriodSchema } from '../contracts/dashboard';
import type { Actor } from '../db/actor';
import { requireRequestActor } from '../lib/request-actor';
import { createDashboardService } from '../services/DashboardService';
import { fileResponse, handleFileRequest } from './file-response';

export function createDashboardExportApi(deps: {
    requestActor?: () => Promise<Actor>;
    service?: Pick<ReturnType<typeof createDashboardService>, 'exportCsv'>;
} = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createDashboardService();

    return (request: Request) => handleFileRequest('api.dashboard.export', async () => {
        const actor = await requestActor();
        const period = dashboardPeriodSchema.safeParse(await request.json().catch(() => null));
        if (!period.success) throw new CrmApiError('CRM_VALIDATION');
        const csv = await service.exportCsv(actor, period.data);
        const response = fileResponse(Buffer.from(csv, 'utf8'), 'text/csv; charset=utf-8', DASHBOARD_CSV_FILENAME);
        response.headers.set('Cache-Control', 'private, no-store');
        return response;
    });
}

export const handleDashboardExportApi = createDashboardExportApi();
