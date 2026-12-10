import { z } from 'zod';

const money = z.number().int().min(0).max(999_999_999_999);
const percent = z.number().min(0).max(1000);
const label = z.string().trim().max(120);
const quarterShare = z.number().min(0).max(100).multipleOf(0.01);
/** Percentage with up to two decimals, as typed on the distribution screen. */
const weight = z.number().min(0).max(100).multipleOf(0.01);
const yearSchema = z.number().int().min(2000).max(9999);

export const planningGoalModeSchema = z.enum(['revenue', 'profit_absolute', 'profit_percent']);

export const planningPremisesSchema = z.strictObject({
    staff: z.array(z.strictObject({
        role: label, salary_cents: money, count: z.number().int().min(0).max(10_000), ramp_up_months: z.number().min(0).max(120),
    })).max(100),
    payroll_tax_percent: percent,
    fixed_costs: z.array(z.strictObject({ name: label, value_cents: money })).max(100),
    variable_costs: z.array(z.strictObject({ name: label, percent })).max(100),
    goal: z.discriminatedUnion('mode', [
        z.strictObject({ mode: z.literal('revenue'), amount_cents: money }),
        z.strictObject({ mode: z.literal('profit_absolute'), amount_cents: money }),
        z.strictObject({ mode: z.literal('profit_percent'), percent }),
    ]),
    average_ticket_cents: money,
    conversion_rate_percent: percent,
    quarterly_percentages: z.strictObject({ q1: quarterShare, q2: quarterShare, q3: quarterShare, q4: quarterShare }),
});

/** Projections of a Scenario; money in BRL cents, monthly unless the name says otherwise. */
export const planningMetricsSchema = z.strictObject({
    total_headcount: z.number().int(),
    total_payroll_with_taxes_cents: z.number().int(),
    total_fixed_expenses_cents: z.number().int(),
    effective_fixed_costs_cents: z.number().int(),
    total_variable_percent: z.number(),
    monthly_revenue_goal_cents: z.number().int(),
    gross_revenue_cents: z.number().int(),
    ramp_up_loss_cents: z.number().int(),
    projected_gross_revenue_cents: z.number().int(),
    variable_costs_cents: z.number().int(),
    gross_margin_cents: z.number().int(),
    net_profit_cents: z.number().int(),
    net_margin_percent: z.number(),
    required_deals: z.number().int(),
    required_opportunities: z.number().int(),
    break_even_cents: z.number().int(),
    quarterly_sum_percent: z.number(),
});

export const planningComparisonSchema = z.strictObject({
    name: z.string(),
    annual_fixed_costs_cents: z.number().int(),
    variable_percent: z.number(),
    annual_target_revenue_cents: z.number().int(),
});

export const planningCalculationSchema = z.strictObject({
    metrics: planningMetricsSchema,
    comparison: planningComparisonSchema.nullable(),
});

export const planningScenarioCreateSchema = z.strictObject({
    name: z.string().trim().min(1).max(200),
    premises: planningPremisesSchema,
});

export const planningScenarioSchema = planningScenarioCreateSchema.extend({
    id: z.uuid(),
    created_at: z.iso.datetime(),
    total_headcount: z.number().int(),
    monthly_revenue_goal_cents: z.number().int(),
});

const weightsSchema = z.array(z.strictObject({ seller_id: z.uuid(), weight })).min(1).max(200);

export const planningDistributionRequestSchema = z.strictObject({
    scenario_id: z.uuid(),
    year: yearSchema,
    /** `null` asks the server for an equal split. */
    weights: weightsSchema.nullable(),
});

export const planningDistributionSchema = z.strictObject({
    monthly_revenue_goal_cents: z.number().int(),
    total_weight_percent: z.number(),
    weights_valid: z.boolean(),
    /** Goals of the listed Sellers in that year that applying would change. */
    overwritten_goal_count: z.number().int(),
    sellers: z.array(z.strictObject({
        seller_id: z.uuid(), name: z.string(), weight: z.number(),
        monthly_cents: z.number().int(), yearly_cents: z.number().int(),
        quarterly_cents: z.tuple([z.number().int(), z.number().int(), z.number().int(), z.number().int()]),
    })),
});

export const planningApplySchema = z.strictObject({ scenario_id: z.uuid(), year: yearSchema, weights: weightsSchema });

export const planningApplyResultSchema = z.strictObject({
    seller_count: z.number().int(),
    created_count: z.number().int(),
    updated_count: z.number().int(),
});

export const listPlanningScenariosArgsSchema = z.tuple([]);
export const calculatePlanningArgsSchema = z.tuple([planningPremisesSchema, z.uuid().nullable()]);
export const createPlanningScenarioArgsSchema = z.tuple([planningScenarioCreateSchema]);
export const deletePlanningScenarioArgsSchema = z.tuple([z.uuid()]);
export const previewPlanningDistributionArgsSchema = z.tuple([planningDistributionRequestSchema]);
export const applyPlanningScenarioArgsSchema = z.tuple([planningApplySchema]);

export type PlanningGoalMode = z.infer<typeof planningGoalModeSchema>;
export type PlanningPremises = z.infer<typeof planningPremisesSchema>;
export type PlanningMetrics = z.infer<typeof planningMetricsSchema>;
export type PlanningComparison = z.infer<typeof planningComparisonSchema>;
export type PlanningCalculation = z.infer<typeof planningCalculationSchema>;
export type PlanningScenarioCreate = z.infer<typeof planningScenarioCreateSchema>;
export type PlanningScenario = z.infer<typeof planningScenarioSchema>;
export type PlanningDistributionRequest = z.infer<typeof planningDistributionRequestSchema>;
export type PlanningDistribution = z.infer<typeof planningDistributionSchema>;
export type PlanningApply = z.infer<typeof planningApplySchema>;
export type PlanningApplyResult = z.infer<typeof planningApplyResultSchema>;
