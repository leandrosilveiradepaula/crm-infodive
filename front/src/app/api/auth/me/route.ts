import { handleSessionApi } from '@crm/back/api/session';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function GET() {
    return runWithNextContext(() => handleSessionApi());
}
