import { downloadFile } from './file-download';
import { callDomainApi } from './rpc-client';
import type {
    ChangeProposalStatusInput, ProposalDetail, ProposalEditorData, ProposalExportFormat, ProposalSummary, SaveProposalInput,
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

/** Downloads the file the server renders from a saved version. */
export function downloadProposalExport(proposalId: string, version: number, format: ProposalExportFormat, number: string): Promise<void> {
    return downloadFile('/api/proposals/export', { proposal_id: proposalId, version, format },
        `proposta-${number}-v${version}.${format}`, 'Não foi possível exportar a proposta.');
}
