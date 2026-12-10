import { handleProposalExportApi } from '@crm/back/api/proposal-export';
import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => observeApi('proposal.export', () => handleProposalExportApi(request)), request);
}
