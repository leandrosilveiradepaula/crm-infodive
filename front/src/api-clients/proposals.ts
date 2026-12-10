import { callDomainApi } from './rpc-client';
import type {
    ChangeProposalStatusInput, ProposalDetail, ProposalEditorData, ProposalSummary, SaveProposalInput,
} from '@crm/back/contracts/proposal-document';

const ENDPOINT = '/api/crm/proposals';

export function listProposals(dealId: string): Promise<ProposalSummary[]> {
    return callDomainApi(ENDPOINT, 'listProposals', [dealId]);
}

export function getProposal(id: string, version?: number): Promise<ProposalDetail> {
    return callDomainApi(ENDPOINT, 'getProposal', version ? [id, version] : [id]);
}

export function getProposalEditor(input: { deal_id: string; proposal_id?: string; version?: number }): Promise<ProposalEditorData> {
    return callDomainApi(ENDPOINT, 'getProposalEditor', [input]);
}

export function saveProposal(input: SaveProposalInput): Promise<ProposalDetail> {
    return callDomainApi(ENDPOINT, 'saveProposal', [input]);
}

export function changeProposalStatus(id: string, input: ChangeProposalStatusInput): Promise<ProposalDetail> {
    return callDomainApi(ENDPOINT, 'changeProposalStatus', [id, input]);
}

export function deleteProposal(id: string, revision: number): Promise<{ id: string }> {
    return callDomainApi(ENDPOINT, 'deleteProposal', [id, revision]);
}

/** Downloads the PDF the server renders from a saved version. */
export async function downloadProposalPdf(proposalId: string, version: number, fileName: string): Promise<void> {
    const response = await fetch('/api/proposals/generate-pdf', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal_id: proposalId, version }),
    });
    if (!response.ok) {
        const failure = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(failure?.error?.message ?? 'Não foi possível gerar o PDF.');
    }
    const url = window.URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
}
