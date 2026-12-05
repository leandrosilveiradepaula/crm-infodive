import { handleGamificationApi } from '@crm/back/api/gamification';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleGamificationApi(request));
}
