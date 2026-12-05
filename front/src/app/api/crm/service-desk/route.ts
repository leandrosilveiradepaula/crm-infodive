import { handleServiceDeskApi } from '@crm/back/api/service-desk';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleServiceDeskApi(request));
}
