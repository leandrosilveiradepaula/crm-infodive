import { handleAcceptanceTermApi } from '@crm/back/api/acceptance-term';
import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => observeApi('delivery.acceptance_term', () => handleAcceptanceTermApi(request)), request);
}
