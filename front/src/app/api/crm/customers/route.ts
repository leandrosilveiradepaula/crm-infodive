import { handleCustomersApi } from '@crm/back/api/customers';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleCustomersApi(request), request);
}
