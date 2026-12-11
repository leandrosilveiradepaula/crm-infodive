import { handleDashboardExportApi } from '@crm/back/api/dashboard-export';
import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';

export function POST(request: Request) {
    return runWithNextContext(() => observeApi('dashboard.export', () => handleDashboardExportApi(request)), request);
}
