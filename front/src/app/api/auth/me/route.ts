import { handleSessionApi } from '@crm/back/api/session';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function GET(request?: Request) {
    return runWithNextContext(() => handleSessionApi(), request);
}
