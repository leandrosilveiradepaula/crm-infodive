import { handleDeliveryApi } from '@crm/back/api/delivery';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handleDeliveryApi(request), request);
}
