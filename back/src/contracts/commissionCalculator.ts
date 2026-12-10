import type { Deal } from './deal';
import type { Profile } from './profile';
import { calculateLegacyCommission } from '../domain/commission';
import type { CommissionCategory } from './commission-rules';

export interface CommissionResult {
    commission: number;
    netMargin: number;
    appliedRate?: number;
    debug?: {
        deduction: number;
        productsCount: number;
        hasRules: boolean;
    };
}

export function calculateDealCommission(
    deal: Partial<Deal>,
    ownerRules: Profile['commission_rules'] | string | null,
    legacyRate: number = 0
): CommissionResult {
    // Legacy parity adapter: removed in Story 9.2 when the front consumes the API.
    // Story 1.3 freezes sub-cent values, so only this adapter exposes the exact
    // rational totals as currency numbers; the new domain returns integer cents.
    const deduction = (deal.commission_deduction ?? 21) / 100;
    const products = deal.deal_products || [];

    let rules: Profile['commission_rules'] = undefined;

    if (typeof ownerRules === 'string') {
        try {
            rules = JSON.parse(ownerRules);
        } catch {
            rules = undefined;
        }
    } else {
        rules = ownerRules || undefined;
    }

    const categories: Record<string, CommissionCategory> = {
        hardware: 'hardware', produto: 'hardware', software: 'software',
        licenciamento: 'software', 'serviço': 'services', 'serviços': 'services',
    };
    const toRate = (value: unknown) => Number(value) > 0 ? Number(value) : 0;
    const result = calculateLegacyCommission({
        items: products.map((product) => ({
            unitPrice: product.unit_price || 0,
            cost: product.cost || 0,
            quantity: product.quantity || 0,
            category: categories[(product.category || 'Hardware').toLowerCase()] || 'hardware',
            pricingModel: product.pricing_model,
        })),
        rules: (['hardware', 'software', 'services'] as const).flatMap((category) => [
            { category, accountClassification: 'new' as const, rate: toRate(rules?.[category]?.new) },
            { category, accountClassification: 'base' as const, rate: toRate(rules?.[category]?.base) },
        ]),
        accountClassification: deal.is_new_client ? 'new' : 'base',
        deduction: deal.commission_deduction ?? 21,
        legacyRate: toRate(legacyRate),
    });

    return {
        ...result,
        debug: {
            deduction,
            productsCount: products.length,
            hasRules: !!rules
        }
    };
}

/** A paid amount of zero is a recorded value, not missing history. */
export function frozenCommissionValue(value: unknown): number | null {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}
