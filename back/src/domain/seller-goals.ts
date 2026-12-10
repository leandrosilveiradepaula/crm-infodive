import type { SellerGoal } from '../contracts/seller-goals';

export type GoalAmount = Pick<SellerGoal, 'seller_id' | 'period' | 'period_number' | 'target_cents'>;

/** Soma das próprias Metas (de um ano e uma moeda) em cada período que tem alguma Meta. */
export function totalGoalsByPeriod(goals: readonly GoalAmount[]) {
    const totals = new Map<string, Pick<SellerGoal, 'period' | 'period_number' | 'target_cents'> & { seller_count: number }>();
    for (const { period, period_number, target_cents } of goals) {
        const key = `${period}:${period_number}`;
        const total = totals.get(key) ?? { period, period_number, target_cents: 0, seller_count: 0 };
        totals.set(key, { ...total, target_cents: total.target_cents + target_cents, seller_count: total.seller_count + 1 });
    }
    return [...totals.values()];
}

/**
 * Vendedores cuja Meta anual não bate com a soma dos quatro trimestres (de um ano e uma moeda).
 * Meta não definida conta como zero. Diferença positiva: falta nos trimestres; negativa: sobra.
 */
export function findAnnualQuarterMismatches(goals: readonly GoalAmount[]) {
    const differences = new Map<string, number>();
    for (const { seller_id, period, target_cents } of goals) {
        if (period === 'month') continue;
        const signed = period === 'year' ? target_cents : -target_cents;
        differences.set(seller_id, (differences.get(seller_id) ?? 0) + signed);
    }
    return [...differences]
        .filter(([, difference]) => difference !== 0)
        .map(([seller_id, difference_cents]) => ({ seller_id, difference_cents }));
}
