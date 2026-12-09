import { handleAuthApi } from '@crm/back/api/auth';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    return runWithNextContext(() => handleAuthApi(request), request);
}

export async function POST(request: Request) {
    return runWithNextContext(() => handleAuthApi(request), request);
}
