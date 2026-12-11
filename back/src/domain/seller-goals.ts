import type { OpportunityItemRecord } from '../contracts/opportunity-item';
import type { SellerGoal, SellerGoalWithProgress } from '../contracts/seller-goals';
import { businessMonth } from './opportunity';
import { totalOpportunityItems } from './opportunity-item';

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

/** Venda que conta para a Meta: já ganha, com data de fechamento. Cancelamento (13.9) entra aqui e só aqui. */
export type GoalSale = {
    owner_id: string;
    currency: SellerGoal['currency'];
    won_at: Date;
    items: readonly OpportunityItemRecord[];
};

const periodKey = (seller: string, currency: SellerGoal['currency'], year: number,
    period: SellerGoal['period'], number: number) => `${seller}:${currency}:${year}:${period}:${number}`;
const goalKey = (goal: SellerGoal) => periodKey(goal.seller_id, goal.currency, goal.year, goal.period, goal.period_number);

/**
 * Soma cada venda no mês, trimestre e ano de fechamento (fuso de São Paulo) do próprio vendedor.
 * Percentual em pontos-base inteiros, arredondado meio para cima; Meta zero não tem percentual.
 */
export function calculateSellerGoalProgress(goals: readonly SellerGoal[], sales: readonly GoalSale[]): SellerGoalWithProgress[] {
    const totals = new Map(goals.map(goal => [goalKey(goal), BigInt(0)]));
    for (const sale of sales) {
        const { year, month } = businessMonth(sale.won_at);
        const keys = [
            periodKey(sale.owner_id, sale.currency, year, 'month', month),
            periodKey(sale.owner_id, sale.currency, year, 'quarter', Math.ceil(month / 3)),
            periodKey(sale.owner_id, sale.currency, year, 'year', 1),
        ].filter(key => totals.has(key));
        if (keys.length === 0) continue;
        const value = BigInt(totalOpportunityItems(sale.items, sale.currency));
        for (const key of keys) totals.set(key, totals.get(key)! + value);
    }
    return goals.map(goal => {
        const achieved = totals.get(goalKey(goal))!;
        const target = BigInt(goal.target_cents);
        return {
            ...goal,
            achieved_cents: Number(achieved),
            progress_bps: target === BigInt(0) ? null : Number((achieved * BigInt(20000) + target) / (target * BigInt(2))),
        };
    });
}
