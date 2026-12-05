import { handlePriceListsApi } from '@crm/back/api/price-lists';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handlePriceListsApi(request));
}
