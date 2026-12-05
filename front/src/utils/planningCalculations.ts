import type { Scenario } from '@/types/goal';

export type GoalMode = 'revenue' | 'profit_absolute' | 'profit_percent';

export interface PlanningStaffItem {
    id: string;
    role: string;
    salary: number;
    count: number;
    rampUp?: number;
}

export interface PlanningCostItem {
    id: string;
    name: string;
    value: number;
}

export interface QuarterlyPercentages {
    q1: number;
    q2: number;
    q3: number;
    q4: number;
}

export interface PlanningComparisonData {
    name: string;
    fixedCosts: number;
    variableCostPercent: number;
    targetRevenue: number;
}

export interface PlanningMetricsInput {
    staff: PlanningStaffItem[];
    payrollTax: number;
    fixedCostItems: PlanningCostItem[];
    variableCostItems: PlanningCostItem[];
    goalMode: GoalMode;
    goalValue: number | string;
    avgTicket: number | string;
    conversionRate: number | string;
}

export interface PlanningMetricsResult {
    totalPayroll: number;
    totalPayrollWithTaxes: number;
    totalOpEx: number;
    effectiveFixedCosts: number;
    totalVariablePercent: number;
    monthlyRevenueGoal: number;
    totalHeadcount: number;
    avgMonthlyQuotaPerSeller: number;
    totalRampUpLostMonths: number;
    annualRampUpLoss: number;
    monthlyRampUpLoss: number;
    grossRevenue: number;
    projectedGrossRevenue: number;
    variableCostsValue: number;
    grossMargin: number;
    netProfit: number;
    netMargin: number;
    requiredDeals: number;
    requiredOpportunities: number;
    breakEvenPoint: number;
}

export interface HydratedPlanningScenario {
    fixedCostItems: PlanningCostItem[];
    variableCostItems: PlanningCostItem[];
    desiredMargin: number;
    staff: PlanningStaffItem[];
    payrollTax?: number;
    goalMode?: GoalMode;
    goalValue?: number;
    qPct: QuarterlyPercentages;
}

export const DEFAULT_STAFF: PlanningStaffItem[] = [
    { id: '1', role: 'SDR / Pré-vendas', salary: 3500, count: 2, rampUp: 1 },
    { id: '2', role: 'Closer / Vendedor', salary: 6000, count: 3, rampUp: 3 },
    { id: '3', role: 'Gerente de Vendas', salary: 12000, count: 1, rampUp: 0 },
];

export const DEFAULT_FIXED_COSTS: PlanningCostItem[] = [
    { id: '1', name: 'Aluguel & Condomínio', value: 4500 },
    { id: '2', name: 'Software & Licenças', value: 3500 },
    { id: '3', name: 'Marketing (Fixo)', value: 5000 },
    { id: '4', name: 'Contabilidade & Jurídico', value: 1500 },
];

export const DEFAULT_VARIABLE_COSTS: PlanningCostItem[] = [
    { id: '1', name: 'Impostos (Simples/Presumido)', value: 12.5 },
    { id: '2', name: 'Comissão (Média)', value: 5.0 },
    { id: '3', name: 'Taxa Adm. Cartão/Boleto', value: 1.5 },
];

export const DEFAULT_QUARTERLY_PERCENTAGES: QuarterlyPercentages = {
    q1: 25,
    q2: 25,
    q3: 25,
    q4: 25,
};

export function sumQuarterlyPercentages(qPct: QuarterlyPercentages): number {
    return qPct.q1 + qPct.q2 + qPct.q3 + qPct.q4;
}

export function calculateComparisonData(
    scenarios: Scenario[],
    compareScenarioId: string | null,
): PlanningComparisonData | undefined {
    if (!compareScenarioId) return undefined;
    const comp = scenarios.find((s) => s.id === compareScenarioId);
    if (!comp) return undefined;

    const compVariablePercent = comp.variable_costs.reduce((acc, i) => acc + (i.value || 0), 0);
    const compPayroll = comp.staff?.reduce((acc, item) => acc + item.salary * item.count, 0) || 0;
    const compPayrollTax = comp.payroll_tax ?? 70;
    const compTotalPayrollWithTaxes = compPayroll * (1 + compPayrollTax / 100);
    const compTotalOpEx = comp.fixed_costs.reduce((acc, i) => acc + (i.value || 0), 0);
    const compEffectiveFixedCosts = compTotalOpEx + compTotalPayrollWithTaxes;

    return {
        name: comp.name,
        fixedCosts: compEffectiveFixedCosts * 12,
        variableCostPercent: compVariablePercent,
        targetRevenue: (comp.revenue_goal || 0) * 12,
    };
}

export function calculatePlanningMetrics(input: PlanningMetricsInput): PlanningMetricsResult {
    const {
        staff,
        payrollTax,
        fixedCostItems,
        variableCostItems,
        goalMode,
        goalValue,
        avgTicket,
        conversionRate,
    } = input;

    // A. Staffing Costs
    const totalPayroll = staff.reduce((acc, item) => acc + item.salary * item.count, 0);
    const totalPayrollWithTaxes = totalPayroll * (1 + payrollTax / 100);

    // B. Total Fixed Costs (Payroll + OpEx)
    const totalOpEx = fixedCostItems.reduce((acc, i) => acc + (i.value || 0), 0);
    const effectiveFixedCosts = totalOpEx + totalPayrollWithTaxes;

    // C. Variable Costs (%)
    const totalVariablePercent = variableCostItems.reduce((acc, i) => acc + (i.value || 0), 0);

    // D. Revenue & P&L Simulation (Dynamic based on Goal Mode)
    let monthlyRevenueGoal = 0;
    const safeGoalValue = Number(goalValue) || 0;
    const safeAvgTicket = Number(avgTicket) || 0;
    const safeConversionRate = Number(conversionRate) || 0;

    if (goalMode === 'revenue') {
        monthlyRevenueGoal = safeGoalValue;
    } else if (goalMode === 'profit_absolute') {
        const contributionMargin = 1 - totalVariablePercent / 100;
        monthlyRevenueGoal = contributionMargin > 0 ? (effectiveFixedCosts + safeGoalValue) / contributionMargin : 0;
    } else if (goalMode === 'profit_percent') {
        const denominator = 1 - totalVariablePercent / 100 - safeGoalValue / 100;
        monthlyRevenueGoal = denominator > 0 ? effectiveFixedCosts / denominator : 0;
    }

    const totalHeadcount = staff.reduce((acc, s) => acc + s.count, 0);
    const avgMonthlyQuotaPerSeller = totalHeadcount > 0 ? monthlyRevenueGoal / totalHeadcount : 0;

    // Calculate ramp-up financial impact (lost quota months)
    const totalRampUpLostMonths = staff.reduce((acc, item) => acc + ((item.rampUp || 0) / 2) * item.count, 0);
    const annualRampUpLoss = totalRampUpLostMonths * avgMonthlyQuotaPerSeller;
    const monthlyRampUpLoss = annualRampUpLoss / 12;

    const grossRevenue = monthlyRevenueGoal;
    const projectedGrossRevenue = grossRevenue - monthlyRampUpLoss;
    const variableCostsValue = projectedGrossRevenue * (totalVariablePercent / 100);
    const grossMargin = projectedGrossRevenue - variableCostsValue;
    const netProfit = grossMargin - effectiveFixedCosts;
    const netMargin = projectedGrossRevenue > 0 ? (netProfit / projectedGrossRevenue) * 100 : 0;

    // E. Reverse Funnel
    const requiredDeals = Math.ceil(monthlyRevenueGoal / (safeAvgTicket || 1));
    const requiredOpportunities = Math.ceil(requiredDeals / ((safeConversionRate || 1) / 100));

    // F. Break Even
    const contributionMarginRatio = 1 - totalVariablePercent / 100;
    const breakEvenPoint = contributionMarginRatio > 0 ? effectiveFixedCosts / contributionMarginRatio : 0;

    return {
        totalPayroll,
        totalPayrollWithTaxes,
        totalOpEx,
        effectiveFixedCosts,
        totalVariablePercent,
        monthlyRevenueGoal,
        totalHeadcount,
        avgMonthlyQuotaPerSeller,
        totalRampUpLostMonths,
        annualRampUpLoss,
        monthlyRampUpLoss,
        grossRevenue,
        projectedGrossRevenue,
        variableCostsValue,
        grossMargin,
        netProfit,
        netMargin,
        requiredDeals,
        requiredOpportunities,
        breakEvenPoint,
    };
}

export function hydrateScenarioIntoPlanningState(scenario: Scenario): HydratedPlanningScenario {
    const staff: PlanningStaffItem[] =
        scenario.staff && scenario.staff.length > 0
            ? scenario.staff.map((st, idx) => ({ ...st, id: idx.toString(), rampUp: st.rampUp || 0 }))
            : [{ id: '1', role: 'Vendedores (Misto)', salary: 5000, count: scenario.headcount, rampUp: 0 }];

    const goalValue =
        scenario.input_goal_value !== undefined
            ? scenario.input_goal_value
            : scenario.revenue_goal !== undefined
              ? scenario.revenue_goal
              : undefined;

    return {
        fixedCostItems: scenario.fixed_costs,
        variableCostItems: scenario.variable_costs,
        desiredMargin: scenario.desired_margin,
        staff,
        payrollTax: scenario.payroll_tax,
        goalMode: scenario.goal_mode,
        goalValue,
        qPct: scenario.quarterly_percentages ?? { ...DEFAULT_QUARTERLY_PERCENTAGES },
    };
}
