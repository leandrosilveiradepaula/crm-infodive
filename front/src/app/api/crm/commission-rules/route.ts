import { handleCommissionRulesApi } from '@crm/back/api/commission-rules';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => handleCommissionRulesApi(request), request);
}
