import { describe, expect, it } from 'vitest';
import { findAnnualQuarterMismatches, totalGoalsByPeriod, type GoalAmount } from '../src/domain/seller-goals';

const goal = (seller_id: string, period: GoalAmount['period'], period_number: number, target_cents: number): GoalAmount =>
    ({ seller_id, period, period_number, target_cents });
const quarters = (seller: string, ...cents: number[]) => cents.map((value, index) => goal(seller, 'quarter', index + 1, value));

describe('annual goal against the sum of its quarters (Story 9.5)', () => {
    it('reports nothing when the four quarters add up to the annual goal', () => {
        expect(findAnnualQuarterMismatches([goal('a', 'year', 1, 100), ...quarters('a', 10, 20, 30, 40)])).toEqual([]);
    });

    it('reports the cents missing from the quarters, counting an undefined quarter as zero', () => {
        expect(findAnnualQuarterMismatches([goal('a', 'year', 1, 100), ...quarters('a', 10, 20)]))
            .toEqual([{ seller_id: 'a', difference_cents: 70 }]);
    });

    it('reports a negative difference when the quarters exceed the annual goal, even an undefined one', () => {
        expect(findAnnualQuarterMismatches([goal('a', 'year', 1, 100), ...quarters('a', 101), ...quarters('b', 5)]))
            .toEqual([{ seller_id: 'a', difference_cents: -1 }, { seller_id: 'b', difference_cents: -5 }]);
    });

    it('compares each Seller separately and ignores monthly goals', () => {
        expect(findAnnualQuarterMismatches([
            goal('a', 'year', 1, 10), ...quarters('a', 10), goal('b', 'month', 1, 999), goal('c', 'year', 1, 3),
        ])).toEqual([{ seller_id: 'c', difference_cents: 3 }]);
    });
});

describe('total of the goals themselves', () => {
    it('adds the goals of every Seller within the same period only', () => {
        expect(totalGoalsByPeriod([
            goal('a', 'year', 1, 100), goal('b', 'year', 1, 50), goal('a', 'quarter', 1, 7), goal('a', 'quarter', 2, 9),
        ])).toEqual([
            { period: 'year', period_number: 1, target_cents: 150, seller_count: 2 },
            { period: 'quarter', period_number: 1, target_cents: 7, seller_count: 1 },
            { period: 'quarter', period_number: 2, target_cents: 9, seller_count: 1 },
        ]);
    });

    it('has no total when there is no goal, instead of an invented zero', () => {
        expect(totalGoalsByPeriod([])).toEqual([]);
    });
});
