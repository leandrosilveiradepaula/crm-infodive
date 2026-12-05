import { handleProductsApi } from '@crm/back/api/products';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleProductsApi(request), request);
}
