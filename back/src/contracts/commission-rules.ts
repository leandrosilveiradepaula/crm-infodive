import { z } from 'zod';

export const commissionCategorySchema = z.enum(['hardware', 'software', 'services']);
// Classification belongs to the calculation, without coupling rules to an Account row (Story 5.1).
export const accountClassificationSchema = z.enum(['new', 'base']);
export const commissionRateSchema = z.number().int().min(0).max(10_000);

export const commissionRuleCreateSchema = z.strictObject({
    seller_id: z.uuid(),
    category: commissionCategorySchema,
    account_classification: accountClassificationSchema,
    rate_bps: commissionRateSchema,
});
export const commissionRuleUpdateSchema = z.strictObject({
    rate_bps: commissionRateSchema,
    revision: z.number().int().nonnegative(),
});
export const commissionRuleSchema = commissionRuleCreateSchema.extend({
    id: z.uuid(),
    revision: z.number().int().nonnegative(),
});
export const commissionRulesListArgsSchema = z.tuple([z.strictObject({ seller_id: z.uuid().optional() })]);
export const commissionRulesCreateArgsSchema = z.tuple([commissionRuleCreateSchema]);
export const commissionRulesUpdateArgsSchema = z.tuple([z.uuid(), commissionRuleUpdateSchema]);
export const commissionRulesDeleteArgsSchema = z.tuple([z.uuid(), z.number().int().nonnegative()]);

/** What the Order keeps of the rules of the day it was won; the commission is paid with this, whatever changes later. */
export const commissionSnapshotSchema = z.strictObject({
    version: z.literal(1),
    owner_id: z.uuid(),
    account_classification: accountClassificationSchema,
    deduction_bps: commissionRateSchema,
    /** Rate used when no rule of the Seller matches. */
    fallback_rate_bps: commissionRateSchema,
    rates: z.array(z.strictObject({ category: commissionCategorySchema, account_classification: accountClassificationSchema, rate_bps: commissionRateSchema })),
    /** Active Campaigns of the day, kept so a later change does not rewrite the sale. */
    campaigns: z.array(z.strictObject({
        id: z.uuid(), name: z.string(), start_date: z.string(), end_date: z.string(),
        target_cents: z.number().int().min(0), currency: z.string(),
    })),
});
export type CommissionSnapshot = z.infer<typeof commissionSnapshotSchema>;
export type CommissionCategory = z.infer<typeof commissionCategorySchema>;
export type AccountClassification = z.infer<typeof accountClassificationSchema>;
export type CommissionRule = z.infer<typeof commissionRuleSchema>;
export type CommissionRuleCreate = z.infer<typeof commissionRuleCreateSchema>;
export type CommissionRuleUpdate = z.infer<typeof commissionRuleUpdateSchema>;
