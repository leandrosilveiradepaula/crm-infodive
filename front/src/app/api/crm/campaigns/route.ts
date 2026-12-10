import { handleCampaignsApi } from '@crm/back/api/campaigns';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handleCampaignsApi(request), request);
}
