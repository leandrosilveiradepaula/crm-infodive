import { CrmApiError } from '../contracts/api-rpc';
import { CLOSING_EVIDENCE_CATEGORIES, type BillingType } from '../contracts/opportunity';
import { MAX_OPPORTUNITY_CENTS } from '../contracts/opportunity-item';
import type { OrderBillingEntity } from '../contracts/sales';

interface ClosingItem {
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
 * One Order per Distributor. Until P2 is answered the total stays as crm_close_deal_atomic computes it:
 * quantity x unit price of every Item, optional ones included, with no recurrence multiplier.
 */
export function buildClosingOrders<TItem extends ClosingItem>(items: readonly TItem[], billingType: BillingType): ClosingOrder<TItem>[] {
    const groups = new Map<string | null, TItem[]>();
    for (const item of items) {
        const group = groups.get(item.distributor_id);
        if (group) group.push(item);
        else groups.set(item.distributor_id, [item]);
    }
    return Array.from(groups, ([distributorId, group]) => {
        const total = group.reduce((sum, item) => sum + BigInt(item.quantity) * BigInt(item.unit_price_cents), BigInt(0));
        if (total > BigInt(MAX_OPPORTUNITY_CENTS)) throw new CrmApiError('CRM_VALIDATION', 'O total do Pedido excede o limite.');
        return {
            distributor_id: distributorId,
            billing_entity: billingType === 'direct' ? 'infodive' : 'distributor',
            total_cents: Number(total),
            items: group,
        };
    });
}

interface EvidenceCandidate {
    entity_type: string;
    entity_id: string;
    status: string;
    category: string;
}

export function missingClosingRequirements(dealId: string, evidence: EvidenceCandidate | null, itemCount: number): string[] {
    const missing: string[] = [];
    const valid = evidence?.entity_type === 'deal' && evidence.entity_id === dealId && evidence.status === 'active'
        && CLOSING_EVIDENCE_CATEGORIES.some(category => category.id === evidence.category);
    if (!valid) {
        missing.push('anexar a Evidência de fechamento (' + CLOSING_EVIDENCE_CATEGORIES.map(category => category.label).join(', ') + ')');
    }
    if (itemCount === 0) missing.push('cadastrar ao menos um Item');
    return missing;
}
