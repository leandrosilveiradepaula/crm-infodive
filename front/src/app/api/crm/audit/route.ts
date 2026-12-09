import { handleAuditApi } from '@crm/back/api/audit';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handleAuditApi(request), request);
}
