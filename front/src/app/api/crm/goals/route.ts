import { handleGoalsApi } from '@crm/back/api/goals';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleGoalsApi(request));
}
