/* Offline browser fixture: synthetic goals only; all write operations forbidden. */
const sellers = Array.from({ length: 6 }, (_, i) => ({ id: 'qa-synthetic-user-' + i, name: 'Operador QA ' + (i + 1) }));
const forbidden = async () => { throw new Error('QA fixture forbids goal mutations'); };

export async function listGoalSellers() { return sellers; }
export async function listSellerGoals({ year, currency }: { year: number; currency: string }) {
    return sellers.map((seller, i) => ({
        id: 'qa-synthetic-goal-' + i, seller_id: seller.id, seller_name: seller.name,
        year, period: 'year', period_number: 1, currency, target_cents: 40_000_000, revision: 0,
        achieved_cents: 20_000_000, progress_percent: 50,
    }));
}
export async function getSellerGoalsSummary() {
    return {
        totals: [{ period: 'year', period_number: 1, target_cents: 240_000_000, seller_count: sellers.length }],
        annual_mismatches: [{ seller_id: sellers[0].id, difference_cents: 5_000_000 }],
    };
}
export const createSellerGoal = forbidden;
export const updateSellerGoal = forbidden;
export const deleteSellerGoal = forbidden;
