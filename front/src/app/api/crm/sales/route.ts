import { handleSalesApi } from '@crm/back/api/sales';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleSalesApi(request), request);
}
