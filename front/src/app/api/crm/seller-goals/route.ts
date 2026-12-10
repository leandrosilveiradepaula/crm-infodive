import { handleSellerGoalsApi } from '@crm/back/api/seller-goals';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handleSellerGoalsApi(request), request);
}
