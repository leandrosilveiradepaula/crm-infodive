import { z } from 'zod';

export const MAX_OPPORTUNITY_CENTS = 99_999_999_999_999;
const cents = z.number().int().min(0).max(MAX_OPPORTUNITY_CENTS);
/** FR-11: the commission category of an Item that is not in the catalog. */
export const itemCategorySchema = z.enum(['hardware', 'software', 'services']);
export type ItemCategory = z.infer<typeof itemCategorySchema>;
export const itemRecurrenceSchema = z.enum(['one_time', 'monthly', 'annual']);

export const opportunityItemInputSchema = z.strictObject({
    name: z.string().trim().min(1).max(200),
    quantity: z.number().int().min(1).max(100_000),
    pricing_model: itemRecurrenceSchema,
    is_optional: z.boolean(),
    /** Required when the Item has no catalog Product; a catalog Item takes the category of its Product. */
    category: itemCategorySchema.nullable(),
    parent_id: z.uuid().nullable(),
    distributor_id: z.uuid().nullable(),
    is_bid: z.boolean(),
    is_usd: z.boolean(),
    present_in_usd: z.boolean(),
    cost_cents: cents.nullable(),
    usd_cost_cents: cents.nullable(),
    exchange_rate: z.string().regex(/^(?:[0-9]{1,6})(?:\.[0-9]{1,6})?$/).refine(value => Number(value) > 0).nullable(),
    margin_bps: z.number().int().min(-1_000_000).max(9_999).nullable(),
    explicit_price_cents: cents.nullable(),
});

export const opportunityItemMutationSchema = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('add'), revision: z.number().int().positive(), item: opportunityItemInputSchema }),
    z.strictObject({ action: z.literal('edit'), revision: z.number().int().positive(), id: z.uuid(), item: opportunityItemInputSchema }),
    z.strictObject({ action: z.literal('remove'), revision: z.number().int().positive(), id: z.uuid() }),
]);
export const listOpportunityItemsArgsSchema = z.tuple([z.uuid()]);
export const mutateOpportunityItemsArgsSchema = z.tuple([z.uuid(), opportunityItemMutationSchema]);

export type OpportunityItemInput = z.infer<typeof opportunityItemInputSchema>;
export type OpportunityItemMutation = z.infer<typeof opportunityItemMutationSchema>;
export interface OpportunityItemRecord extends OpportunityItemInput {
    id: string;
    sku?: string;
    product_id?: string;
    /** Effective values in BRL, including any per-item exchange rate. */
    effective_cost_cents: number;
    unit_price_cents: number;
    /** Optional Item bought by the customer; marked only when the Opportunity is won. */
    purchased: boolean;
}
export interface OpportunityItemsSnapshot {
    items: OpportunityItemRecord[];
    revision: number;
    value_cents: number;
    currency: 'BRL' | 'USD';
}
