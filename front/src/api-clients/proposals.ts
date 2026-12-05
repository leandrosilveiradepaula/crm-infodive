import { callDomainApi } from './rpc-client';
import type { Proposal } from '@crm/back/contracts/proposal';

const ENDPOINT = '/api/crm/proposals';

export type ProposalActionResult =
    | { success: true; data: Proposal }
    | { success: false; error: string };

export async function getProposals(dealId: string): Promise<Proposal[]> {
    return callDomainApi<Proposal[]>(ENDPOINT, 'getProposals', [dealId]);
}

export async function createProposalAction(
    proposalData: Partial<Proposal>,
): Promise<ProposalActionResult> {
    return callDomainApi<ProposalActionResult>(ENDPOINT, 'createProposalAction', [proposalData]);
}

export async function updateProposalAction(
    id: string,
    updates: Partial<Proposal>,
): Promise<ProposalActionResult> {
    return callDomainApi<ProposalActionResult>(ENDPOINT, 'updateProposalAction', [id, updates]);
}

export async function deleteProposalAction(
    id: string,
    dealId?: string,
): Promise<{ success: true } | { success: false; error: string }> {
    return callDomainApi<{ success: true } | { success: false; error: string }>(
        ENDPOINT,
        'deleteProposalAction',
        [id, dealId],
    );
}
