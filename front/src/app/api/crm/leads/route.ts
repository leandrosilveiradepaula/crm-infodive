import { handleLeadsApi } from '@crm/back/api/leads';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleLeadsApi(request), request);
}
