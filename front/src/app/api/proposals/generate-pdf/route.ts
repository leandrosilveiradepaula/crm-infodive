import { handleProposalPdfApi } from '@crm/back/api/proposal-pdf';
import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';

export async function POST(request: Request) {
    return runWithNextContext(() => observeApi('proposal.pdf.generate', () => handleProposalPdfApi(request)), request);
}
