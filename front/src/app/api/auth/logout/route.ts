import { handleLogoutApi } from '@crm/back/api/auth';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleLogoutApi(request), request);
}
