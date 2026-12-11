import { isRpcFailure, isRpcSuccess } from '@crm/back/contracts/api-rpc';
import type { SignatureReceipt, SignProposalInput } from '@crm/back/contracts/proposal-signature';
import type { CreatedProposalLink, CreateProposalLinkInput, PublicProposal } from '@crm/back/contracts/public-proposal';
import { callDomainApi, RpcClientError } from './rpc-client';

export function createProposalLink(proposalId: string, input: CreateProposalLinkInput): Promise<CreatedProposalLink> {
    return callDomainApi('/api/crm/proposals', 'createProposalLink', [proposalId, input]);
}

const publicPath = (token: string) => `/api/proposals/public/${encodeURIComponent(token)}`;

async function unwrap<T>(response: Response): Promise<T> {
    const payload: unknown = await response.json().catch(() => null);
    if (isRpcFailure(payload)) throw new RpcClientError(payload.error.code, payload.error.message);
    if (!response.ok || !isRpcSuccess(payload)) throw new RpcClientError('CRM_INTERNAL');
    return payload.data as T;
}

/** Anonymous calls: the token in the path is the only credential. */
export async function readPublicProposal(token: string, signal?: AbortSignal): Promise<PublicProposal> {
    return unwrap(await fetch(publicPath(token), { credentials: 'omit', signal }));
}

export async function signPublicProposal(token: string, input: SignProposalInput): Promise<SignatureReceipt> {
    return unwrap(await fetch(`${publicPath(token)}/signature`, {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    }));
}
