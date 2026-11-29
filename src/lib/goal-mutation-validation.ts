import type { UserGoalData, Campaign } from '@/types/goal';

function record(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finiteNonnegative(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Privileged profile mutations must never accept role/organization/status or identity fields. */
export function validateGoalMutation(value: unknown): Partial<UserGoalData> | null {
    if (!record(value)) return null;
    const keys = Object.keys(value);
    if (!keys.length || keys.some(k => !['monthly_goal', 'yearly_goal', 'quarterly_goals', 'commission_rules'].includes(k))) return null;
    for (const k of ['monthly_goal', 'yearly_goal']) {
        if (Object.hasOwn(value, k) && !finiteNonnegative(value[k])) return null;
    }
    if (Object.hasOwn(value, 'quarterly_goals')) {
        const q = value.quarterly_goals;
        if (!record(q) || Object.keys(q).length !== 4 ||
            !['q1','q2','q3','q4'].every(k => finiteNonnegative(q[k]))) return null;
    }
    if (Object.hasOwn(value, 'commission_rules')) {
        const rules = value.commission_rules;
        if (!record(rules) || Object.keys(rules).length !== 3 ||
            !['hardware','software','services'].every(k => {
                const rate = rules[k];
                return record(rate) && Object.keys(rate).length === 2 &&
                    finiteNonnegative(rate.base) && rate.base <= 100 &&
                    finiteNonnegative(rate.new) && rate.new <= 100;
            })) return null;
    }
    return value as Partial<UserGoalData>;
}

export function validateCampaignMutation(value: unknown): Partial<Campaign> | null {
    if (!record(value)) return null;
    const keys = Object.keys(value);
    if (!keys.length || keys.some(k => !['name','description','start_date','end_date','active','commission_percent','commission_absolute'].includes(k))) return null;
    if (Object.hasOwn(value, 'name') && (typeof value.name !== 'string' || !value.name.trim())) return null;
    if (Object.hasOwn(value, 'active') && typeof value.active !== 'boolean') return null;
    for (const k of ['commission_percent','commission_absolute']) {
        if (Object.hasOwn(value,k) && !finiteNonnegative(value[k])) return null;
    }
    if (typeof value.commission_percent === 'number' && value.commission_percent > 100) return null;
    return value as Partial<Campaign>;
}

export function validateDistributionWeights(weights: unknown, userIds: string[]): weights is { user_id: string; weight: number }[] {
    if (!Array.isArray(weights) || weights.length !== userIds.length || !weights.length) return false;
    const allowed = new Set(userIds);
    const seen = new Set<string>();
    let total = 0;
    for (const w of weights) {
        if (!record(w) || typeof w.user_id !== 'string' || !allowed.has(w.user_id) ||
            seen.has(w.user_id) || !finiteNonnegative(w.weight) || w.weight > 100) return false;
        seen.add(w.user_id);
        total += w.weight;
    }
    return Math.abs(total - 100) < 0.5;
}
