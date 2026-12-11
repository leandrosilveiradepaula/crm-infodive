import { CLOSING_EVIDENCE_CATEGORIES, type BillingType } from '../contracts/opportunity';
import type { OrderBillingEntity } from '../contracts/order';
import { countedOpportunityItems, totalOrderCountedItems } from './opportunity-item';

interface ClosingItem {
    id: string;
    parent_id: string | null;
    is_optional: boolean;
    purchased: boolean;
    pricing_model: string;
    distributor_id: string | null;
    quantity: number;
    unit_price_cents: number;
}

export interface ClosingOrder<TItem extends ClosingItem> {
    distributor_id: string | null;
    billing_entity: OrderBillingEntity;
    total_cents: number;
    items: TItem[];
}

/**
 * One Order per Distributor, with the counted Items only (a bought optional counts, an unbought one stays out). The total
 * is the same sum the funnel uses: a monthly Item counts 12 months.
 */
export function buildClosingOrders<TItem extends ClosingItem>(items: readonly TItem[], billingType: BillingType): ClosingOrder<TItem>[] {
    const groups = new Map<string | null, TItem[]>();
    for (const item of countedOpportunityItems(items)) {
        const group = groups.get(item.distributor_id);
        if (group) group.push(item);
        else groups.set(item.distributor_id, [item]);
    }
    return Array.from(groups, ([distributorId, group]) => ({
        distributor_id: distributorId,
        billing_entity: billingType === 'direct' ? 'infodive' : 'distributor',
        total_cents: totalOrderCountedItems(group),
        items: group,
    }));
}

interface EvidenceCandidate {
    entity_type: string;
    entity_id: string;
    status: string;
    category: string;
}

interface SignedProposalCandidate {
    deal_id: string;
    status: string;
    signed_source: string | null;
}

/** Only the client's own signature counts: a manual acceptance still needs a file. */
export function isSignedProposalEvidence(dealId: string, proposal: SignedProposalCandidate | null): boolean {
    return proposal?.deal_id === dealId && proposal.status === 'signed' && proposal.signed_source === 'public_link';
}

export function missingClosingRequirements(dealId: string, evidence: EvidenceCandidate | null, itemCount: number,
    signedProposal: SignedProposalCandidate | null = null, registeredItemCount = itemCount): string[] {
    const missing: string[] = [];
    const validFile = evidence?.entity_type === 'deal' && evidence.entity_id === dealId && evidence.status === 'active'
        && CLOSING_EVIDENCE_CATEGORIES.some(category => category.id === evidence.category);
    if (!validFile && !isSignedProposalEvidence(dealId, signedProposal)) {
        missing.push('anexar a Evidência de fechamento (' + CLOSING_EVIDENCE_CATEGORIES.map(category => category.label).join(', ') + ')');
    }
    // Items that exist but do not count: only optional ones, none of them marked as bought.
    if (itemCount === 0) missing.push(registeredItemCount > 0 ? 'marcar ao menos um Item opcional comprado' : 'cadastrar ao menos um Item');
    return missing;
}
