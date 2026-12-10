import type { ProposalState } from '../contracts/proposal-document';

/** AD-18. `viewed` is written by the public link; a new version returns the Proposal to `draft`. */
const PROPOSAL_TRANSITIONS: Readonly<Record<ProposalState, readonly ProposalState[]>> = {
    draft: ['sent', 'signed'],
    sent: ['viewed', 'rejected', 'signed'],
    viewed: ['rejected', 'signed'],
    rejected: [],
    signed: [],
};

export function canTransitionProposal(from: ProposalState, to: ProposalState): boolean {
    return PROPOSAL_TRANSITIONS[from].includes(to);
}

/** A signed Proposal is frozen: no new version, no status change, no removal. */
export function isProposalFrozen(status: ProposalState): boolean {
    return status === 'signed';
}

/** Only a draft that never reached the client may be removed. */
export function proposalHasHistory(proposal: { status: ProposalState; sent_at: Date | null }): boolean {
    return proposal.status !== 'draft' || proposal.sent_at !== null;
}

const saoPauloYear = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' });

export function proposalYear(now: Date): number {
    return Number(saoPauloYear.format(now));
}

export function formatProposalNumber(year: number, sequence: number): string {
    return `PROP-${year}-${String(sequence).padStart(4, '0')}`;
}
