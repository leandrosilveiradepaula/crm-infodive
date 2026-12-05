import { handleDashboardApi } from '@crm/back/api/dashboard';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleDashboardApi(request));
}
