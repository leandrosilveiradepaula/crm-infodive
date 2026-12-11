import { z } from 'zod';

export const goalCurrencySchema = z.enum(['BRL', 'USD']);
export const goalPeriodSchema = z.enum(['month', 'quarter', 'year']);
export const goalAmountSchema = z.number().int().min(0).max(99_999_999_999_999);
const yearSchema = z.number().int().min(1).max(9999);
const revisionSchema = z.number().int().min(0).max(2_147_483_646);

const goalFieldsSchema = z.strictObject({
    seller_id: z.uuid(),
    year: yearSchema,
    period: goalPeriodSchema,
    period_number: z.number().int().min(1).max(12),
    currency: goalCurrencySchema,
    target_cents: goalAmountSchema,
});

function validPeriod(goal: z.infer<typeof goalFieldsSchema>) {
    return goal.period_number <= (goal.period === 'month' ? 12 : goal.period === 'quarter' ? 4 : 1);
}

const periodError = { message: 'Período inválido para a meta.', path: ['period_number'] };
export const sellerGoalCreateSchema = goalFieldsSchema.refine(validPeriod, periodError);
export const sellerGoalSchema = goalFieldsSchema.extend({
    id: z.uuid(), revision: revisionSchema, seller_name: z.string(),
}).refine(validPeriod, periodError);
export const sellerGoalUpdateSchema = z.strictObject({ target_cents: goalAmountSchema, revision: revisionSchema });
export const sellerGoalFiltersSchema = z.strictObject({
    seller_id: z.uuid().optional(), year: yearSchema.optional(), currency: goalCurrencySchema.optional(),
});
export const goalSellerSchema = z.strictObject({ id: z.uuid(), name: z.string() });
export const sellerGoalsSummaryFiltersSchema = z.strictObject({ year: yearSchema, currency: goalCurrencySchema });
export const sellerGoalsSummarySchema = z.strictObject({
    totals: z.array(z.strictObject({
        period: goalPeriodSchema, period_number: z.number().int(), target_cents: z.number().int(), seller_count: z.number().int(),
    })),
    /** Meta anual menos a soma dos trimestres: positivo falta nos trimestres, negativo sobra. */
    annual_mismatches: z.array(z.strictObject({ seller_id: z.uuid(), difference_cents: z.number().int() })),
});
export const listSellerGoalsArgsSchema = z.tuple([sellerGoalFiltersSchema]);
export const getSellerGoalsSummaryArgsSchema = z.tuple([sellerGoalsSummaryFiltersSchema]);
export const listGoalSellersArgsSchema = z.tuple([]);
export const createSellerGoalArgsSchema = z.tuple([sellerGoalCreateSchema]);
export const updateSellerGoalArgsSchema = z.tuple([z.uuid(), sellerGoalUpdateSchema]);
export const deleteSellerGoalArgsSchema = z.tuple([z.uuid(), revisionSchema]);

export type SellerGoal = z.infer<typeof sellerGoalSchema>;
export type SellerGoalWithProgress = SellerGoal & {
    achieved_cents: number;
    /** Percentual atingido em pontos-base (100% = 10000); null quando a Meta é zero. */
    progress_bps: number | null;
};
export type SellerGoalCreate = z.infer<typeof sellerGoalCreateSchema>;
export type SellerGoalUpdate = z.infer<typeof sellerGoalUpdateSchema>;
export type SellerGoalFilters = z.infer<typeof sellerGoalFiltersSchema>;
export type GoalSeller = z.infer<typeof goalSellerSchema>;
export type SellerGoalsSummaryFilters = z.infer<typeof sellerGoalsSummaryFiltersSchema>;
export type SellerGoalsSummary = z.infer<typeof sellerGoalsSummarySchema>;
