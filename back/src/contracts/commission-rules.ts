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

export type CommissionCategory = z.infer<typeof commissionCategorySchema>;
export type AccountClassification = z.infer<typeof accountClassificationSchema>;
export type CommissionRule = z.infer<typeof commissionRuleSchema>;
export type CommissionRuleCreate = z.infer<typeof commissionRuleCreateSchema>;
export type CommissionRuleUpdate = z.infer<typeof commissionRuleUpdateSchema>;
