import { handleReportsApi } from '@crm/back/api/reports';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleReportsApi(request));
}
