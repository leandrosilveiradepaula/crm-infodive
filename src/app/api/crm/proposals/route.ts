import { handleProposalsApi } from '@/api/proposals';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleProposalsApi(request), request);
}
