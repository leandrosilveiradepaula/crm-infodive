import { handlePlanningApi } from '@crm/back/api/planning';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handlePlanningApi(request), request);
}
