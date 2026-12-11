import { isRpcFailure, isRpcSuccess } from '@crm/back/contracts/api-rpc';
import type { CreatedProposalLink, CreateProposalLinkInput, PublicProposal } from '@crm/back/contracts/public-proposal';
import { callDomainApi, RpcClientError } from './rpc-client';

export function createProposalLink(proposalId: string, input: CreateProposalLinkInput): Promise<CreatedProposalLink> {
    return callDomainApi('/api/crm/proposals', 'createProposalLink', [proposalId, input]);
}

/** Anonymous read: the token in the path is the only credential. */
export async function readPublicProposal(token: string, signal?: AbortSignal): Promise<PublicProposal> {
    const response = await fetch(`/api/proposals/public/${encodeURIComponent(token)}`, { credentials: 'omit', signal });
    const payload: unknown = await response.json().catch(() => null);
    if (isRpcFailure(payload)) throw new RpcClientError(payload.error.code, payload.error.message);
    if (!response.ok || !isRpcSuccess(payload)) throw new RpcClientError('CRM_INTERNAL');
    return payload.data as PublicProposal;
}
