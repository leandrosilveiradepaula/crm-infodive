import { handleTeamApi } from '@crm/back/api/team';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handleTeamApi(request), request);
}
