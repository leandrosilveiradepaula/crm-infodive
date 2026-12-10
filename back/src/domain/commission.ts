import type { AccountClassification, CommissionCategory } from '../contracts/commission-rules';

export const DEFAULT_COMMISSION_DEDUCTION_BPS = 2100;
export const RESERVE_COMMISSION_RATE_BPS = 200;
const RATE_SCALE = BigInt(10_000);
const ZERO = BigInt(0);

export interface CommissionItem {
    readonly unitPriceCents: number;
    readonly costCents: number;
    readonly quantity: number;
    readonly category: CommissionCategory;
    readonly pricingModel?: string;
}

export interface CommissionRate {
    readonly category: CommissionCategory;
    readonly accountClassification: AccountClassification;
    readonly rateBps: number;
}

export interface CommissionInput {
    readonly items: readonly CommissionItem[];
    readonly rules: readonly CommissionRate[];
    readonly accountClassification: AccountClassification;
    readonly deductionBps?: number;
    readonly legacyRateBps?: number;
}

function integer(value: number, name: string, minimum: number, maximum = Number.MAX_SAFE_INTEGER): bigint {
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
        throw new RangeError(`Invalid ${name}`);
    }
    return BigInt(value);
}

function safeNumber(value: bigint): number {
    const result = Number(value);
    if (!Number.isSafeInteger(result)) throw new RangeError('Commission exceeds safe integer range');
    return result;
}

/** Half up, including negative margins: a midpoint rounds away from zero. */
export function roundCommissionRatio(numerator: bigint, denominator: bigint): number {
    if (denominator <= ZERO) throw new RangeError('Invalid denominator');
    const magnitude = numerator < ZERO ? -numerator : numerator;
    const rounded = (magnitude + denominator / BigInt(2)) / denominator;
    return safeNumber(numerator < ZERO ? -rounded : rounded);
}

function rateFor(input: CommissionInput, category: CommissionCategory): number {
    const selected = input.rules.find((rule) => rule.category === category
        && rule.accountClassification === input.accountClassification)?.rateBps ?? 0;
    const base = input.rules.find((rule) => rule.category === category
        && rule.accountClassification === 'base')?.rateBps ?? 0;
    return selected || base || input.legacyRateBps || RESERVE_COMMISSION_RATE_BPS;
}

/** Shared exact core. No intermediate rounding, including between deduction and rate. */
export function calculateExactCommission(input: CommissionInput) {
    const deduction = integer(input.deductionBps ?? DEFAULT_COMMISSION_DEDUCTION_BPS, 'deduction', 0, 10_000);
    integer(input.legacyRateBps ?? 0, 'legacy rate', 0, 10_000);
    for (const rule of input.rules) integer(rule.rateBps, 'rate', 0, 10_000);
    let netMarginNumerator = ZERO;
    let commissionNumerator = ZERO;
    let appliedRateBps = 0;
    for (const item of input.items) {
        const price = integer(item.unitPriceCents, 'price', 0);
        const cost = integer(item.costCents, 'cost', 0);
        const quantity = integer(item.quantity, 'quantity', 0);
        const multiplier = BigInt(item.pricingModel === 'monthly' ? 12 : 1);
        const net = (price - cost) * quantity * multiplier * (RATE_SCALE - deduction);
        appliedRateBps = rateFor(input, item.category);
        netMarginNumerator += net;
        commissionNumerator += net * BigInt(appliedRateBps);
    }
    return { netMarginNumerator, commissionNumerator, appliedRateBps,
        netMarginDenominator: RATE_SCALE, commissionDenominator: RATE_SCALE * RATE_SCALE };
}

/** All public monetary results are safe integer cents; round only the final totals. */
export function calculateCommission(input: CommissionInput) {
    const exact = calculateExactCommission(input);
    return {
        netMarginCents: roundCommissionRatio(exact.netMarginNumerator, exact.netMarginDenominator),
        commissionCents: roundCommissionRatio(exact.commissionNumerator, exact.commissionDenominator),
        appliedRateBps: exact.appliedRateBps,
    };
}
