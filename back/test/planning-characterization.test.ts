import { describe, expect, it } from 'vitest';
import goalsSqlFixture from '../../test/fixtures/characterization/commission/goals-atomic-sql.cases.json';
import distributionFixture from '../../test/fixtures/characterization/commission/goals-distribution.cases.json';
import planningFixture from '../../test/fixtures/characterization/commission/planning-calculations.cases.json';
import {
    areQuarterlyPercentagesValid, areWeightsValid, calculateComparisonData, calculatePlanningMetrics, distributeGoals,
    splitEqually, sumQuarterlyPercentages, type PlanningMetricsInput,
} from '../src/domain/planning';

/** The cases frozen by Story 1.3, now run against the domain that replaced the front and the SQL function. */
describe('Story 1.3 characterization — Planning projections in the domain', () => {
    it.each(planningFixture.calculatePlanningMetricsCases)('case: $name', ({ input, expected }) => {
        const result = calculatePlanningMetrics(input as PlanningMetricsInput);
        for (const [key, expectedValue] of Object.entries(expected)) {
            expect(result[key as keyof typeof result], `metric ${key}`).toBeCloseTo(expectedValue, 8);
        }
    });

    it.each(planningFixture.quarterlySumCases)('case: $name', ({ qPct, expected }) => {
        expect(sumQuarterlyPercentages(qPct)).toBe(expected);
    });

    it('annualizes a compared scenario with the default 70% payroll tax', () => {
        const scenario = planningFixture.comparisonScenario;
        expect(calculateComparisonData([scenario], scenario.id)).toEqual(scenario.expectedComparison);
        expect(calculateComparisonData([scenario], null)).toBeUndefined();
        expect(calculateComparisonData([scenario], 'ffffffff-ffff-4fff-8fff-ffffffffffff')).toBeUndefined();
    });
});

describe('Story 1.3 characterization — Goal distribution in cents', () => {
    const { revenueGoal, equalSplitThreeSellersExpected, customSplitThreeSellers } = distributionFixture.distributionModalCases;
    const quarters = { q1: 25, q2: 25, q3: 25, q4: 25 };
    const toExpected = (items: typeof customSplitThreeSellers) => items.map((item) => ({
        seller_id: item.user_id, weight: item.weight,
        monthly_cents: item.monthly * 100, yearly_cents: item.yearly * 100,
    }));

    it('splits three Sellers into 33.33 / 33.33 / 33.34 with the frozen monthly and yearly amounts', () => {
        const weights = splitEqually(equalSplitThreeSellersExpected.map((item) => item.user_id));
        expect(distributeGoals(revenueGoal * 100, quarters, weights))
            .toMatchObject(toExpected(equalSplitThreeSellersExpected));
    });

    it('applies custom weights 50 / 30 / 20 with the frozen amounts', () => {
        const weights = customSplitThreeSellers.map((item) => ({ seller_id: item.user_id, weight: item.weight }));
        expect(distributeGoals(revenueGoal * 100, quarters, weights)).toMatchObject(toExpected(customSplitThreeSellers));
    });

    it('gives a single Seller the whole goal', () => {
        expect(splitEqually(['only'])).toEqual([{ seller_id: 'only', weight: 100 }]);
    });

    it.each(distributionFixture.validateDistributionWeightsCases)('weights: $name', ({ userIds, weights, expectedValid }) => {
        expect(areWeightsValid(weights.map((item) => ({ seller_id: item.user_id, weight: item.weight })), userIds))
            .toBe(expectedValid);
    });

    // The SQL function also took no weights and used an exact 1/N. The screen never did that: it always sent the
    // two-decimal split above, and applying now requires explicit weights. Only that 1/3 case is not reproducible.
    const sqlCases = goalsSqlFixture.validCases.filter((testCase) =>
        testCase.id !== 'null-weights-equal-1-over-3-and-null-quarters-default-25');

    it.each(sqlCases)('matches crm_apply_goals_atomic to the cent: $id', (testCase) => {
        const keys = testCase.profiles.map((profile) => profile.key);
        const weights = testCase.weights?.map((item) => ({ seller_id: item.key, weight: item.weight })) ?? splitEqually(keys);
        const qPct = testCase.quarterlyPercentages ?? quarters;
        expect(areWeightsValid(weights, keys)).toBe(true);
        expect(areQuarterlyPercentagesValid(qPct)).toBe(true);

        const result = distributeGoals(testCase.revenueGoal * 100, qPct, weights);
        expect(result).toHaveLength(testCase.expectedUpdated);
        for (const [key, expected] of Object.entries(testCase.expectedProfiles)) {
            const quarterly = expected.quarterly_goals;
            expect(result.find((item) => item.seller_id === key)).toMatchObject({
                monthly_cents: expected.monthly_goal * 100,
                yearly_cents: expected.yearly_goal * 100,
                quarterly_cents: [quarterly.q1, quarterly.q2, quarterly.q3, quarterly.q4].map((value) => value * 100),
            });
        }
    });

    it.each(goalsSqlFixture.rejectedCases)('rejects what the SQL function rejected: $id', (testCase) => {
        const keys = testCase.profiles.map((profile) => profile.key);
        const weightsValid = !testCase.weights
            || areWeightsValid(testCase.weights.map((item) => ({ seller_id: item.key, weight: item.weight })), keys);
        const quartersValid = areQuarterlyPercentagesValid(testCase.quarterlyPercentages ?? quarters);
        expect(testCase.expectedError === 'CRM_GOALS_QUARTERS_INVALID' ? quartersValid : weightsValid).toBe(false);
    });

    it('rounds half a cent up, month first, then year and quarters from it', () => {
        expect(distributeGoals(1, { q1: 25, q2: 25, q3: 25, q4: 25 }, [{ seller_id: 'a', weight: 50 }]))
            .toEqual([{ seller_id: 'a', weight: 50, monthly_cents: 1, yearly_cents: 12, quarterly_cents: [3, 3, 3, 3] }]);
    });
});
