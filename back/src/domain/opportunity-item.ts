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
): Omit<OpportunityItemRecord, 'id' | 'sku' | 'product_id'> {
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

export function totalOpportunityItems(items: readonly OpportunityItemRecord[], currency: 'BRL' | 'USD'): number {
    const remainingChildren = new Map(items.map(item => [item.id, 0]));
    const subtotals = new Map<string, bigint>();
    for (const item of items) {
        const price = opportunityItemUnitPrice(item.unit_price_cents, currency, item.exchange_rate);
        subtotals.set(item.id, BigInt(price) * BigInt(item.quantity) * BigInt(getRecurringPricingMultiplier(item.pricing_model)));
        if (item.parent_id) {
            const count = remainingChildren.get(item.parent_id);
            if (count === undefined) throw new CrmApiError('CRM_VALIDATION', 'O pacote deve pertencer à mesma oportunidade.');
            remainingChildren.set(item.parent_id, count + 1);
        }
    }

    const leaves = items.filter(item => remainingChildren.get(item.id) === 0);
    let processed = 0;
    let base = BigInt(0);
    let bestOption = BigInt(0);

    // Sum from leaves to roots, including all descendants of each root package.
    const byId = new Map(items.map(item => [item.id, item]));
    while (leaves.length) {
        const item = leaves.pop()!;
        const subtotal = subtotals.get(item.id)!;
        processed += 1;
        if (item.parent_id) {
            const parentId = item.parent_id;
            subtotals.set(parentId, subtotals.get(parentId)! + subtotal);
            const left = remainingChildren.get(parentId)! - 1;
            remainingChildren.set(parentId, left);
            if (left === 0) leaves.push(byId.get(parentId)!);
        } else if (!item.is_optional) {
            base += subtotal;
        } else if (subtotal > bestOption) {
            bestOption = subtotal;
        }
    }
    if (processed !== items.length) throw new CrmApiError('CRM_VALIDATION', 'Um pacote não pode conter a si mesmo.');
    return boundedCents(base > 0 ? base : bestOption);
}
