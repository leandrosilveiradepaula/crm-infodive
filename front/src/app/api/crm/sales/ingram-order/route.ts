import { handleIngramOrderApi } from '@crm/back/api/ingram-order';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handleIngramOrderApi(request), request);
}
