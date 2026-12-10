import { validateDistributionWeights } from '../contracts/goal-mutation-validation';
import type { PlanningComparison, PlanningGoalMode, PlanningMetrics, PlanningPremises } from '../contracts/planning';
import { roundCommissionRatio } from './commission';

/** Inputs in reais, the shape the characterization of Story 1.3 froze. */
export interface PlanningMetricsInput {
    staff: readonly { salary: number; count: number; rampUp?: number }[];
    payrollTax: number;
    fixedCostItems: readonly { value: number }[];
    variableCostItems: readonly { value: number }[];
    goalMode: PlanningGoalMode;
    goalValue: number | string;
    avgTicket: number | string;
    conversionRate: number | string;
}

export interface QuarterlyPercentages { q1: number; q2: number; q3: number; q4: number }

export function sumQuarterlyPercentages(qPct: QuarterlyPercentages): number {
    return qPct.q1 + qPct.q2 + qPct.q3 + qPct.q4;
}

export function calculatePlanningMetrics(input: PlanningMetricsInput) {
    const { staff, payrollTax, fixedCostItems, variableCostItems, goalMode } = input;
    const totalPayroll = staff.reduce((acc, item) => acc + item.salary * item.count, 0);
    const totalPayrollWithTaxes = totalPayroll * (1 + payrollTax / 100);
    const totalOpEx = fixedCostItems.reduce((acc, item) => acc + (item.value || 0), 0);
    const effectiveFixedCosts = totalOpEx + totalPayrollWithTaxes;
    const totalVariablePercent = variableCostItems.reduce((acc, item) => acc + (item.value || 0), 0);

    const goalValue = Number(input.goalValue) || 0;
    const avgTicket = Number(input.avgTicket) || 0;
    const conversionRate = Number(input.conversionRate) || 0;

    let monthlyRevenueGoal = goalValue;
    if (goalMode === 'profit_absolute') {
        const contributionMargin = 1 - totalVariablePercent / 100;
        monthlyRevenueGoal = contributionMargin > 0 ? (effectiveFixedCosts + goalValue) / contributionMargin : 0;
    } else if (goalMode === 'profit_percent') {
        const denominator = 1 - totalVariablePercent / 100 - goalValue / 100;
        monthlyRevenueGoal = denominator > 0 ? effectiveFixedCosts / denominator : 0;
    }

    const totalHeadcount = staff.reduce((acc, item) => acc + item.count, 0);
    const avgMonthlyQuotaPerSeller = totalHeadcount > 0 ? monthlyRevenueGoal / totalHeadcount : 0;
    // Ramp-up costs half of each hire's ramp months in lost quota.
    const totalRampUpLostMonths = staff.reduce((acc, item) => acc + ((item.rampUp || 0) / 2) * item.count, 0);
    const annualRampUpLoss = totalRampUpLostMonths * avgMonthlyQuotaPerSeller;
    const monthlyRampUpLoss = annualRampUpLoss / 12;

    const grossRevenue = monthlyRevenueGoal;
    const projectedGrossRevenue = grossRevenue - monthlyRampUpLoss;
    const variableCostsValue = projectedGrossRevenue * (totalVariablePercent / 100);
    const grossMargin = projectedGrossRevenue - variableCostsValue;
    const netProfit = grossMargin - effectiveFixedCosts;
    const netMargin = projectedGrossRevenue > 0 ? (netProfit / projectedGrossRevenue) * 100 : 0;

    const requiredDeals = Math.ceil(monthlyRevenueGoal / (avgTicket || 1));
    const requiredOpportunities = Math.ceil(requiredDeals / ((conversionRate || 1) / 100));
    const contributionMarginRatio = 1 - totalVariablePercent / 100;
    const breakEvenPoint = contributionMarginRatio > 0 ? effectiveFixedCosts / contributionMarginRatio : 0;

    return {
        totalPayroll, totalPayrollWithTaxes, totalOpEx, effectiveFixedCosts, totalVariablePercent,
        monthlyRevenueGoal, totalHeadcount, avgMonthlyQuotaPerSeller, totalRampUpLostMonths, annualRampUpLoss,
        monthlyRampUpLoss, grossRevenue, projectedGrossRevenue, variableCostsValue, grossMargin, netProfit,
        netMargin, requiredDeals, requiredOpportunities, breakEvenPoint,
    };
}

export interface ComparableScenario {
    id: string;
    name: string;
    fixed_costs: readonly { value: number }[];
    variable_costs: readonly { value: number }[];
    staff?: readonly { salary: number; count: number }[];
    payroll_tax?: number;
    revenue_goal?: number;
}

/** Annualized figures of a saved Scenario, drawn beside the one on screen. */
export function calculateComparisonData(scenarios: readonly ComparableScenario[], compareScenarioId: string | null) {
    const compared = scenarios.find((scenario) => scenario.id === compareScenarioId);
    if (!compared) return undefined;
    const payroll = compared.staff?.reduce((acc, item) => acc + item.salary * item.count, 0) || 0;
    const fixed = compared.fixed_costs.reduce((acc, item) => acc + (item.value || 0), 0)
        + payroll * (1 + (compared.payroll_tax ?? 70) / 100);
    return {
        name: compared.name,
        fixedCosts: fixed * 12,
        variableCostPercent: compared.variable_costs.reduce((acc, item) => acc + (item.value || 0), 0),
        targetRevenue: (compared.revenue_goal || 0) * 12,
    };
}

function metricsInputOf(premises: PlanningPremises): PlanningMetricsInput {
    return {
        staff: premises.staff.map((item) => ({ salary: item.salary_cents / 100, count: item.count, rampUp: item.ramp_up_months })),
        payrollTax: premises.payroll_tax_percent,
        fixedCostItems: premises.fixed_costs.map((item) => ({ value: item.value_cents / 100 })),
        variableCostItems: premises.variable_costs.map((item) => ({ value: item.percent })),
        goalMode: premises.goal.mode,
        goalValue: premises.goal.mode === 'profit_percent' ? premises.goal.percent : premises.goal.amount_cents / 100,
        avgTicket: premises.average_ticket_cents / 100,
        conversionRate: premises.conversion_rate_percent,
    };
}

const toCents = (reais: number) => Math.round(reais * 100);

export function projectScenario(premises: PlanningPremises): PlanningMetrics {
    const metrics = calculatePlanningMetrics(metricsInputOf(premises));
    return {
        total_headcount: metrics.totalHeadcount,
        total_payroll_with_taxes_cents: toCents(metrics.totalPayrollWithTaxes),
        total_fixed_expenses_cents: toCents(metrics.totalOpEx),
        effective_fixed_costs_cents: toCents(metrics.effectiveFixedCosts),
        total_variable_percent: metrics.totalVariablePercent,
        monthly_revenue_goal_cents: toCents(metrics.monthlyRevenueGoal),
        gross_revenue_cents: toCents(metrics.grossRevenue),
        ramp_up_loss_cents: toCents(metrics.monthlyRampUpLoss),
        projected_gross_revenue_cents: toCents(metrics.projectedGrossRevenue),
        variable_costs_cents: toCents(metrics.variableCostsValue),
        gross_margin_cents: toCents(metrics.grossMargin),
        net_profit_cents: toCents(metrics.netProfit),
        net_margin_percent: metrics.netMargin,
        required_deals: metrics.requiredDeals,
        required_opportunities: metrics.requiredOpportunities,
        break_even_cents: toCents(metrics.breakEvenPoint),
        quarterly_sum_percent: sumQuarterlyPercentages(premises.quarterly_percentages),
    };
}

export function compareScenario(scenario: { id: string; name: string; premises: PlanningPremises }): PlanningComparison {
    const input = metricsInputOf(scenario.premises);
    const data = calculateComparisonData([{
        id: scenario.id, name: scenario.name, fixed_costs: input.fixedCostItems, variable_costs: input.variableCostItems,
        staff: input.staff, payroll_tax: input.payrollTax, revenue_goal: calculatePlanningMetrics(input).monthlyRevenueGoal,
    }], scenario.id)!;
    return {
        name: data.name,
        annual_fixed_costs_cents: toCents(data.fixedCosts),
        variable_percent: data.variableCostPercent,
        annual_target_revenue_cents: toCents(data.targetRevenue),
    };
}

/** Same tolerance for each quarter set and weight set: the sum may miss 100 by less than 0.5. */
export function areQuarterlyPercentagesValid(qPct: QuarterlyPercentages): boolean {
    return Object.values(qPct).every((value) => value >= 0 && value <= 100)
        && Math.abs(sumQuarterlyPercentages(qPct) - 100) < 0.5;
}

export interface SellerWeight { seller_id: string; weight: number }

export function areWeightsValid(weights: readonly SellerWeight[], sellerIds: string[]): boolean {
    return validateDistributionWeights(weights.map(({ seller_id, weight }) => ({ user_id: seller_id, weight })), sellerIds);
}

/** Two-decimal shares that add up to 100; the last Seller absorbs the remainder. */
export function splitEqually(sellerIds: readonly string[]): SellerWeight[] {
    const share = Math.round(10_000 / sellerIds.length);
    return sellerIds.map((seller_id, index) => ({
        seller_id,
        weight: (index === sellerIds.length - 1 ? 10_000 - share * (sellerIds.length - 1) : share) / 100,
    }));
}

const BASIS = BigInt(10_000);
const share = (cents: number, percentage: number) =>
    roundCommissionRatio(BigInt(cents) * BigInt(Math.round(percentage * 100)), BASIS);

/**
 * Each Seller's goals from the Scenario's monthly revenue goal, in cents, rounded half up:
 * monthly = goal x weight, yearly = 12 x monthly, quarter = yearly x quarter share.
 * Weights are applied as typed, without renormalizing a sum that is not exactly 100.
 */
export function distributeGoals(
    monthlyRevenueGoalCents: number,
    qPct: QuarterlyPercentages,
    weights: readonly SellerWeight[],
) {
    return weights.map(({ seller_id, weight }) => {
        const monthly_cents = share(monthlyRevenueGoalCents, weight);
        const yearly_cents = monthly_cents * 12;
        return {
            seller_id,
            weight,
            monthly_cents,
            yearly_cents,
            quarterly_cents: [
                share(yearly_cents, qPct.q1), share(yearly_cents, qPct.q2),
                share(yearly_cents, qPct.q3), share(yearly_cents, qPct.q4),
            ] as [number, number, number, number],
        };
    });
}

type GoalPeriod = 'month' | 'quarter' | 'year';
interface GoalKey { seller_id: string; period: GoalPeriod; period_number: number }
export interface PlannedGoal extends GoalKey { target_cents: number }
const goalKey = (goal: GoalKey) => `${goal.seller_id}:${goal.period}:${goal.period_number}`;

/** The 17 goals applying writes for each Seller: the year, its four quarters and its twelve months. */
export function plannedGoals(distribution: ReturnType<typeof distributeGoals>): PlannedGoal[] {
    return distribution.flatMap(({ seller_id, monthly_cents, yearly_cents, quarterly_cents }) => [
        { seller_id, period: 'year' as const, period_number: 1, target_cents: yearly_cents },
        ...quarterly_cents.map((target_cents, index) => ({
            seller_id, period: 'quarter' as const, period_number: index + 1, target_cents,
        })),
        ...Array.from({ length: 12 }, (_, index) => ({
            seller_id, period: 'month' as const, period_number: index + 1, target_cents: monthly_cents,
        })),
    ]);
}

/** What applying has to write: goals that do not exist yet and goals whose value differs. */
export function diffGoals<Existing extends PlannedGoal>(planned: readonly PlannedGoal[], existing: readonly Existing[]) {
    const current = new Map(existing.map((goal) => [goalKey(goal), goal]));
    return {
        create: planned.filter((goal) => !current.has(goalKey(goal))),
        update: planned.flatMap((goal) => {
            const previous = current.get(goalKey(goal));
            return previous && previous.target_cents !== goal.target_cents
                ? [{ previous, target_cents: goal.target_cents }] : [];
        }),
    };
}
