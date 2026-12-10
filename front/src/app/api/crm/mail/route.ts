import { handleMailApi } from '@crm/back/api/mail';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleMailApi(request), request);
}
