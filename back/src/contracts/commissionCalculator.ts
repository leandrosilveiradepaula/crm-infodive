import type { Deal } from './deal';
import type { Profile } from './profile';
import { calculateExactCommission } from '../domain/commission';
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
    const toRate = (value: unknown) => Number(value) > 0 ? Math.round(Number(value) * 100) : 0;
    const exact = calculateExactCommission({
        items: products.map((product) => ({
            unitPriceCents: Math.round((product.unit_price || 0) * 100),
            costCents: Math.round((product.cost || 0) * 100),
            quantity: product.quantity || 0,
            category: categories[(product.category || 'Hardware').toLowerCase()] || 'hardware',
            pricingModel: product.pricing_model,
        })),
        rules: (['hardware', 'software', 'services'] as const).flatMap((category) => [
            { category, accountClassification: 'new' as const, rateBps: toRate(rules?.[category]?.new) },
            { category, accountClassification: 'base' as const, rateBps: toRate(rules?.[category]?.base) },
        ]),
        accountClassification: deal.is_new_client ? 'new' : 'base',
        deductionBps: Math.round(deduction * 10_000),
        legacyRateBps: toRate(legacyRate),
    });

    return {
        commission: Number(exact.commissionNumerator) / Number(exact.commissionDenominator) / 100,
        netMargin: Number(exact.netMarginNumerator) / Number(exact.netMarginDenominator) / 100,
        appliedRate: exact.appliedRateBps / 100,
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
