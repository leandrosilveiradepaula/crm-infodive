import { handleIntegrationsApi } from '@crm/back/api/integrations';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleIntegrationsApi(request));
}
