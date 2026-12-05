import { handleSettingsApi } from '@crm/back/api/settings';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleSettingsApi(request));
}
