import { normalizePresentInUsdState } from './presentInUsd';

export type CurrencyPricingField = 'is_usd' | 'usd_cost' | 'exchange_rate';

type CurrencyPricingState = {
    is_usd?: boolean;
    usd_cost?: number;
    exchange_rate?: number;
    present_in_usd?: boolean;
    is_bid?: boolean;
    cost: number;
    unit_price: number;
    margin: number;
};

export function isCurrencyPricingField(field: unknown): field is CurrencyPricingField {
    return field === 'is_usd' || field === 'usd_cost' || field === 'exchange_rate';
}

const validRate = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;
const validCost = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0;
const cents = (value: number) => Number(value.toFixed(2));

/** Apply an explicit edit without inventing a rate or zeroing the BRL snapshot.
 * Undefined represents a cleared numeric field in the UI; the server payload
 * normalizer persists it as NULL. Existing manual margin/BID semantics remain.
 */
export function applyCurrencyPricingEdit<T extends CurrencyPricingState>(
    current: T,
    field: CurrencyPricingField,
    value: unknown,
): { ok: true; product: T } | { ok: false; error: string } {
    const next = { ...current };
    if (field === 'is_usd') {
        if (typeof value !== 'boolean') return { ok: false, error: 'Modo de moeda inválido.' };
        next.is_usd = value;
    } else if (field === 'exchange_rate') {
        if (value != null && !validRate(value)) return { ok: false, error: 'Informe uma taxa de câmbio positiva e válida.' };
        next.exchange_rate = value == null ? undefined : value;
    } else {
        if (value != null && !validCost(value)) return { ok: false, error: 'Informe um custo USD válido e não negativo.' };
        next.usd_cost = value == null ? undefined : value;
    }

    // Normalize a legacy invalid rate only when the operator explicitly edits currency.
    // An invalid explicit new rate was rejected above; no fallback is introduced.
    if (!validRate(next.exchange_rate)) next.exchange_rate = undefined;

    // Legacy catalog additions can have USD cost zero before USD mode has
    // ever been used. A positive BRL cost must not be erased on activation.
    // Preserve the existing derivation behavior only with an explicit valid rate.
    if (field === 'is_usd' && value === true && !next.is_bid &&
        (next.usd_cost == null || next.usd_cost === 0) && validCost(next.cost) && next.cost > 0) {
        if (validRate(next.exchange_rate)) {
            const derived = cents(next.cost / next.exchange_rate);
            if (!validCost(derived) || derived === 0) return { ok: false, error: 'O custo USD não pode ser derivado com essa taxa. Informe o custo explicitamente.' };
            next.usd_cost = derived;
        } else {
            next.usd_cost = undefined;
        }
    }

    // Do not reprice BID products or BRL-mode products through the USD editor.
    // Preserve the previous financial snapshot while either conversion input is absent.
    if (next.is_usd === true && !next.is_bid && validRate(next.exchange_rate)) {
        if (validCost(next.usd_cost)) {
            const margin = typeof next.margin === 'number' ? next.margin : 20;
            const cost = cents(next.usd_cost * next.exchange_rate);
            const price = cents(cost / (1 - margin / 100));
            if (!Number.isFinite(margin) || margin >= 100 || !validCost(cost) || !validCost(price)) {
                return { ok: false, error: 'Não foi possível calcular valores válidos. Confira a taxa, o custo e a margem.' };
            }
            next.cost = cost;
            next.unit_price = price;
        }
    }
    return { ok: true, product: normalizePresentInUsdState(next) };
}
