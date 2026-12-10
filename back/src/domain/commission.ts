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

interface Ratio {
    readonly numerator: bigint;
    readonly denominator: bigint;
}

/** Temporary input for pre-9.2 consumers with fractional quantities and subcent units. */
export interface LegacyCommissionInput {
    readonly items: readonly {
        unitPrice: number;
        cost: number;
        quantity: number;
        category: CommissionCategory;
        pricingModel?: string;
    }[];
    readonly rules: readonly {
        category: CommissionCategory;
        accountClassification: AccountClassification;
        rate: number;
    }[];
    readonly accountClassification: AccountClassification;
    readonly deduction: number;
    readonly legacyRate: number;
}

interface ExactCommissionInput {
    readonly items: readonly {
        price: Ratio;
        cost: Ratio;
        quantity: Ratio;
        category: CommissionCategory;
        pricingModel?: string;
    }[];
    readonly rules: readonly {
        category: CommissionCategory;
        accountClassification: AccountClassification;
        rate: Ratio;
    }[];
    readonly accountClassification: AccountClassification;
    readonly deduction: Ratio;
    readonly legacyRate: Ratio;
}

function ratio(numerator: bigint, denominator = BigInt(1)): Ratio {
    let a = numerator < ZERO ? -numerator : numerator;
    let b = denominator;
    while (b !== ZERO) [a, b] = [b, a % b];
    return { numerator: numerator / a, denominator: denominator / a };
}

function add(left: Ratio, right: Ratio): Ratio {
    return ratio(left.numerator * right.denominator + right.numerator * left.denominator,
        left.denominator * right.denominator);
}

function multiply(left: Ratio, right: Ratio): Ratio {
    return ratio(left.numerator * right.numerator, left.denominator * right.denominator);
}

/** Parse the decimal representation, including scientific notation, without quantizing units. */
function decimalRatio(value: number): Ratio {
    if (!Number.isFinite(value)) throw new RangeError('Invalid legacy commission input');
    const [mantissa, exponent = '0'] = value.toString().split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    const scale = fraction.length - Number(exponent);
    const numerator = BigInt(whole + fraction);
    return scale >= 0 ? ratio(numerator, BigInt(10) ** BigInt(scale))
        : ratio(numerator * BigInt(10) ** BigInt(-scale));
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

function rateFor(input: ExactCommissionInput, category: CommissionCategory): Ratio {
    const selected = input.rules.find((rule) => rule.category === category
        && rule.accountClassification === input.accountClassification)?.rate;
    const base = input.rules.find((rule) => rule.category === category
        && rule.accountClassification === 'base')?.rate;
    return [selected, base, input.legacyRate].find((rate) => rate && rate.numerator > ZERO)
        ?? ratio(BigInt(RESERVE_COMMISSION_RATE_BPS), RATE_SCALE);
}

/** Shared exact core. No intermediate rounding, including between deduction and rate. */
function calculateExactCommission(input: ExactCommissionInput) {
    let netMargin = ratio(ZERO);
    let commission = ratio(ZERO);
    let appliedRate = ratio(ZERO);
    const retainedMargin = ratio(input.deduction.denominator - input.deduction.numerator,
        input.deduction.denominator);
    for (const item of input.items) {
        const margin = add(item.price, ratio(-item.cost.numerator, item.cost.denominator));
        const quantity = multiply(item.quantity, ratio(BigInt(item.pricingModel === 'monthly' ? 12 : 1)));
        const net = multiply(multiply(margin, quantity), retainedMargin);
        appliedRate = rateFor(input, item.category);
        netMargin = add(netMargin, net);
        commission = add(commission, multiply(net, appliedRate));
    }
    return { netMargin, commission, appliedRate };
}

/** Legacy parity only: remove with its contracts adapter in Story 9.2. */
export function calculateLegacyCommission(input: LegacyCommissionInput) {
    const percent = ratio(BigInt(1), BigInt(100));
    const exact = calculateExactCommission({
        ...input,
        items: input.items.map((item) => ({ ...item,
            price: decimalRatio(item.unitPrice), cost: decimalRatio(item.cost), quantity: decimalRatio(item.quantity) })),
        rules: input.rules.map((rule) => ({ ...rule, rate: multiply(decimalRatio(rule.rate), percent) })),
        deduction: multiply(decimalRatio(input.deduction), percent),
        legacyRate: multiply(decimalRatio(input.legacyRate), percent),
    });
    const asNumber = (value: Ratio) => Number(value.numerator) / Number(value.denominator);
    return { netMargin: asNumber(exact.netMargin), commission: asNumber(exact.commission),
        appliedRate: asNumber(multiply(exact.appliedRate, ratio(BigInt(100)))) };
}

/** New monetary results are safe integer cents; round only the final totals. */
export function calculateCommission(input: CommissionInput) {
    const exact = calculateExactCommission({
        ...input,
        items: input.items.map((item) => ({ ...item,
            price: ratio(integer(item.unitPriceCents, 'price', 0)),
            cost: ratio(integer(item.costCents, 'cost', 0)),
            quantity: ratio(integer(item.quantity, 'quantity', 0)) })),
        rules: input.rules.map((rule) => ({ ...rule, rate: ratio(integer(rule.rateBps, 'rate', 0, 10_000), RATE_SCALE) })),
        deduction: ratio(integer(input.deductionBps ?? DEFAULT_COMMISSION_DEDUCTION_BPS, 'deduction', 0, 10_000), RATE_SCALE),
        legacyRate: ratio(integer(input.legacyRateBps ?? 0, 'legacy rate', 0, 10_000), RATE_SCALE),
    });
    return {
        netMarginCents: roundCommissionRatio(exact.netMargin.numerator, exact.netMargin.denominator),
        commissionCents: roundCommissionRatio(exact.commission.numerator, exact.commission.denominator),
        appliedRateBps: safeNumber(exact.appliedRate.numerator * RATE_SCALE / exact.appliedRate.denominator),
    };
}
