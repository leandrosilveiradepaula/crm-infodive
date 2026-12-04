import { handleSignupApi } from '@/api/auth';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleSignupApi(request));
}
