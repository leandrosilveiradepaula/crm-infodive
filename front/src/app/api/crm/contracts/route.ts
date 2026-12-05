import { handleContractsApi } from '@crm/back/api/contracts';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleContractsApi(request), request);
}
