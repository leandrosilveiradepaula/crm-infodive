import { CrmApiError } from '../contracts/api-rpc';
import { MAX_OPPORTUNITY_CENTS, type OpportunityItemInput, type OpportunityItemRecord } from '../contracts/opportunity-item';
import { getRecurringPricingMultiplier } from '../contracts/dealCalculations';
import { roundCommissionRatio } from './commission';

function rateParts(rate: string): [bigint, bigint] {
    const [whole, fraction = ''] = rate.split('.');
    return [BigInt(whole + fraction), BigInt(10) ** BigInt(fraction.length)];
}

function boundedCents(value: bigint): number {
    if (value > BigInt(MAX_OPPORTUNITY_CENTS)) {
        throw new CrmApiError('CRM_VALIDATION', 'O valor excede o limite da oportunidade.');
    }
    return Number(value);
}

function roundCents(numerator: bigint, denominator: bigint): number {
    // Check the bound before converting bigint to number.
    boundedCents(numerator / denominator);
    return boundedCents(BigInt(roundCommissionRatio(numerator, denominator)));
}

export function priceOpportunityItem(
    item: OpportunityItemInput,
    previous?: OpportunityItemRecord,
): Omit<OpportunityItemRecord, 'id' | 'sku' | 'product_id' | 'purchased'> {
    const pricedFromMargin = item.margin_bps !== null;
    if (item.margin_bps !== null && item.margin_bps >= 10_000) {
        throw new CrmApiError('CRM_VALIDATION', 'A margem deve ser menor que 100%.');
    }
    if (pricedFromMargin && item.explicit_price_cents !== null) {
        throw new CrmApiError('CRM_VALIDATION', 'Informe a margem ou o preço unitário.');
    }
    if (!pricedFromMargin && item.explicit_price_cents === null) {
        throw new CrmApiError('CRM_VALIDATION', 'Informe o preço unitário quando não houver margem.');
    }
    if (item.is_bid && !pricedFromMargin && item.cost_cents === null) {
        throw new CrmApiError('CRM_VALIDATION', 'Informe o custo em reais do Item BID.');
    }

    let usdCost = item.usd_cost_cents;
    // Currency-only edits preserve the BRL snapshot when conversion inputs are incomplete.
    const preserveCost = !item.is_bid && previous && item.cost_cents === previous.cost_cents && (item.is_usd || previous.is_usd);
    let cost = preserveCost ? previous.effective_cost_cents : item.cost_cents;
    if (item.is_usd && !item.is_bid && item.exchange_rate) {
        const [rate, scale] = rateParts(item.exchange_rate);
        if ((!previous?.is_usd || previous.usd_cost_cents === null) && !usdCost && cost) {
            usdCost = roundCents(BigInt(cost) * scale, rate);
            if (usdCost === 0) throw new CrmApiError('CRM_VALIDATION', 'Informe o custo em USD.');
        }
        if (usdCost !== null) cost = roundCents(BigInt(usdCost) * rate, scale);
    }
    if (pricedFromMargin && cost === null) {
        throw new CrmApiError('CRM_VALIDATION', 'Informe o custo para calcular o preço.');
    }
    const effectiveCost = cost ?? 0;
    const unitPrice = item.margin_bps === null
        ? item.explicit_price_cents!
        : roundCents(BigInt(effectiveCost) * BigInt(10_000), BigInt(10_000 - item.margin_bps));

    return {
        ...item,
        usd_cost_cents: usdCost,
        present_in_usd: item.is_usd && item.exchange_rate !== null && item.present_in_usd,
        effective_cost_cents: effectiveCost,
        unit_price_cents: unitPrice,
    };
}

/** FR-11: an Item outside the catalog must say what it is; a catalog Item takes the category of its Product. */
export function requireItemCategory(item: { category: string | null }, hasCatalogProduct: boolean): void {
    if (!hasCatalogProduct && !item.category) {
        throw new CrmApiError('CRM_VALIDATION', 'Escolha a categoria do Item: hardware, software ou serviços.');
    }
}

export function opportunityItemUnitPrice(cents: number, currency: 'BRL' | 'USD', exchangeRate: string | null): number {
    if (currency === 'BRL' || cents === 0) return cents;
    if (!exchangeRate) throw new CrmApiError('CRM_VALIDATION', 'Informe o câmbio por Item para totalizar a oportunidade em USD.');
    const [rate, scale] = rateParts(exchangeRate);
    return roundCents(BigInt(cents) * scale, rate);
}

interface CountableItem {
    id: string;
    parent_id: string | null;
    is_optional: boolean;
    purchased: boolean;
}

/**
 * FR-15: the sale value is everything that was sold. A root Item counts when it is not optional or when it was bought,
 * and its descendants follow the root. An optional root that was not bought leaves its whole package out.
 */
export function countedOpportunityItems<T extends CountableItem>(items: readonly T[]): T[] {
    const byId = new Map(items.map(item => [item.id, item]));
    const counts = (item: T): boolean => {
        const seen = new Set<string>();
        let root = item;
        while (root.parent_id) {
            if (seen.has(root.id)) throw new CrmApiError('CRM_VALIDATION', 'Um pacote não pode conter a si mesmo.');
            seen.add(root.id);
            const parent = byId.get(root.parent_id);
            if (!parent) throw new CrmApiError('CRM_VALIDATION', 'O pacote deve pertencer à mesma oportunidade.');
            root = parent;
        }
        return !root.is_optional || root.purchased;
    };
    return items.filter(counts);
}

/** One Item at its full contract value: quantity x unit price, with a monthly Item counting 12 months. */
export function itemSubtotalCents(item: { quantity: number; unit_price_cents: number; pricing_model: string }): bigint {
    return BigInt(item.unit_price_cents) * BigInt(item.quantity) * BigInt(getRecurringPricingMultiplier(item.pricing_model));
}

/** The only sale value: funnel, Order, Dashboard and Commission base all come from the counted Items. */
export function totalOpportunityItems(items: readonly OpportunityItemRecord[], currency: 'BRL' | 'USD'): number {
    let total = BigInt(0);
    for (const item of countedOpportunityItems(items)) {
        const price = opportunityItemUnitPrice(item.unit_price_cents, currency, item.exchange_rate);
        total += itemSubtotalCents({ ...item, unit_price_cents: price });
    }
    return boundedCents(total);
}

/** Order total of the counted Items of one Distributor, in BRL as the Order stores it. */
export function totalOrderCountedItems(items: readonly { quantity: number; unit_price_cents: number; pricing_model: string }[]): number {
    return boundedCents(items.reduce((sum, item) => sum + itemSubtotalCents(item), BigInt(0)));
}

/**
 * The Seller marks which optional packages were bought when winning. Only top-level optional Items can be marked, and a
 * bought package brings all its descendants. Returns the ids to flag as purchased.
 */
export function resolvePurchasedItemIds(items: readonly CountableItem[], selectedIds: readonly string[]): string[] {
    const byId = new Map(items.map(item => [item.id, item]));
    const selected = new Set(selectedIds);
    for (const id of selected) {
        const item = byId.get(id);
        if (!item) throw new CrmApiError('CRM_VALIDATION', 'O Item comprado deve pertencer à Oportunidade.');
        if (!item.is_optional || item.parent_id) throw new CrmApiError('CRM_VALIDATION', 'Só um Item opcional de nível mais alto pode ser marcado como comprado.');
    }
    const resolved = new Set(selected);
    let grew = resolved.size > 0;
    while (grew) {
        grew = false;
        for (const item of items) {
            if (item.parent_id && resolved.has(item.parent_id) && !resolved.has(item.id)) { resolved.add(item.id); grew = true; }
        }
    }
    return [...resolved];
}
