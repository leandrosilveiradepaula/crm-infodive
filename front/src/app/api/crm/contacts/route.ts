import { handleContactsApi } from '@crm/back/api/contacts';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleContactsApi(request), request);
}
