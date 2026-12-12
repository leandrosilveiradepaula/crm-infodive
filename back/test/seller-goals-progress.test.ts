import { describe, expect, it } from 'vitest';
import type { OpportunityItemInput } from '../src/contracts/opportunity-item';
import type { SellerGoal } from '../src/contracts/seller-goals';
import { calculateSellerGoalProgress, type GoalSale } from '../src/domain/seller-goals';
import { priceOpportunityItem } from '../src/domain/opportunity-item';

const SELLER = '11111111-1111-4111-8111-111111111111';
const OTHER_SELLER = '22222222-2222-4222-8222-222222222222';

const baseItem: OpportunityItemInput = {
    name: 'Item sintético', quantity: 1, pricing_model: 'one_time', is_optional: false, category: 'hardware',
    parent_id: null, distributor_id: null, is_bid: false, is_usd: false, present_in_usd: false,
    cost_cents: 0, usd_cost_cents: null, exchange_rate: null, margin_bps: null, explicit_price_cents: 0,
};

function sale(owner_id: string, won_at: string, price_cents: number, currency: 'BRL' | 'USD' = 'BRL'): GoalSale {
    const item = priceOpportunityItem({ ...baseItem, explicit_price_cents: price_cents });
    return { owner_id, currency, won_at: new Date(won_at), items: [{ id: `item-${price_cents}-${won_at}`, purchased: true, ...item }] };
}

function goal(overrides: Partial<SellerGoal>): SellerGoal {
    return {
        id: '33333333-3333-4333-8333-333333333333', seller_id: SELLER, seller_name: 'Vendedor sintético',
        year: 2026, period: 'month', period_number: 4, currency: 'BRL', target_cents: 10_000, revision: 0,
        ...overrides,
    };
}

describe('seller goal progress', () => {
    it('adds each won sale to its own seller month, quarter and year using the São Paulo calendar', () => {
        const goals = [
            goal({ period: 'month', period_number: 3, target_cents: 10_000 }),
            goal({ period: 'quarter', period_number: 1, target_cents: 10_000 }),
            goal({ period: 'year', period_number: 1, target_cents: 10_000 }),
        ];
        const sales = [
            sale(SELLER, '2026-04-01T02:59:59Z', 1_000), // 31/03 no fuso de São Paulo: março e 1º trimestre
            sale(SELLER, '2026-04-01T03:00:00Z', 2_000), // 01/04: só o ano
            sale(OTHER_SELLER, '2026-03-10T12:00:00Z', 5_000),
            sale(SELLER, '2026-03-10T12:00:00Z', 500, 'USD'),
        ];

        const [month, quarter, year] = calculateSellerGoalProgress(goals, sales);

        expect(month).toMatchObject({ achieved_cents: 1_000, progress_bps: 1_000 });
        expect(quarter).toMatchObject({ achieved_cents: 1_000, progress_bps: 1_000 });
        expect(year).toMatchObject({ achieved_cents: 3_000, progress_bps: 3_000 });
    });

    it('reports no percentage for a zero target but still reports what was sold', () => {
        const [result] = calculateSellerGoalProgress(
            [goal({ target_cents: 0 })],
            [sale(SELLER, '2026-04-10T12:00:00Z', 12_500)],
        );

        expect(result).toMatchObject({ achieved_cents: 12_500, progress_bps: null });
    });

    it('rounds the percentage half up to whole basis points', () => {
        const target = goal({ target_cents: 3 });
        const [third] = calculateSellerGoalProgress([target], [sale(SELLER, '2026-04-10T12:00:00Z', 1)]);
        const [twoThirds] = calculateSellerGoalProgress([target], [sale(SELLER, '2026-04-10T12:00:00Z', 2)]);

        expect(third.progress_bps).toBe(3_333);
        expect(twoThirds.progress_bps).toBe(6_667);
    });

    it('keeps a goal at zero when there is no sale for its seller, currency or period', () => {
        const [result] = calculateSellerGoalProgress(
            [goal({ period: 'month', period_number: 4 })],
            [sale(SELLER, '2026-05-10T12:00:00Z', 9_000), sale(SELLER, '2026-04-10T12:00:00Z', 9_000, 'USD')],
        );

        expect(result).toMatchObject({ achieved_cents: 0, progress_bps: 0 });
    });
});
