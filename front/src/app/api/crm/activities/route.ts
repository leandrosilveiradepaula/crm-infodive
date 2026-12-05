import { handleActivitiesApi } from '@crm/back/api/activities';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleActivitiesApi(request), request);
}
