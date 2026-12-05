import { handleAutomationsApi } from '@crm/back/api/automations';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleAutomationsApi(request), request);
}
