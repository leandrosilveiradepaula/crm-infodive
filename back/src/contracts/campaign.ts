import { z } from 'zod';
import { goalCurrencySchema } from './seller-goals';

const revisionSchema = z.number().int().min(0).max(2_147_483_646);

const campaignFieldsSchema = z.strictObject({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000),
    /** Calendar dates in America/Sao_Paulo; both days belong to the Campaign. */
    start_date: z.iso.date(),
    end_date: z.iso.date(),
    target_cents: z.number().int().min(1).max(99_999_999_999_999),
    currency: goalCurrencySchema,
    active: z.boolean(),
});

const validPeriod = (campaign: { start_date: string; end_date: string }) => campaign.end_date >= campaign.start_date;
const periodError = { message: 'A data final não pode ser anterior à inicial.', path: ['end_date'] };

export const campaignCreateSchema = campaignFieldsSchema.refine(validPeriod, periodError);
export const campaignUpdateSchema = campaignFieldsSchema.extend({ revision: revisionSchema }).refine(validPeriod, periodError);
export const campaignSchema = campaignFieldsSchema.extend({ id: z.uuid(), revision: revisionSchema });

export const campaignProgressSchema = z.strictObject({
    achieved_cents: z.number().int().min(0),
    /** Achieved over target in basis points; may exceed 10000. */
    percent_bps: z.number().int().min(0),
    opportunity_count: z.number().int().min(0),
});
export const campaignListSchema = z.strictObject({
    /** `team`: every Opportunity of the Organization. `own`: only the Seller's contribution. */
    scope: z.enum(['team', 'own']),
    campaigns: z.array(campaignSchema.extend({ progress: campaignProgressSchema })),
});

export const listCampaignsArgsSchema = z.tuple([]);
export const createCampaignArgsSchema = z.tuple([campaignCreateSchema]);
export const updateCampaignArgsSchema = z.tuple([z.uuid(), campaignUpdateSchema]);
export const deleteCampaignArgsSchema = z.tuple([z.uuid(), revisionSchema]);

export type Campaign = z.infer<typeof campaignSchema>;
export type CampaignCreate = z.infer<typeof campaignCreateSchema>;
export type CampaignUpdate = z.infer<typeof campaignUpdateSchema>;
export type CampaignProgress = z.infer<typeof campaignProgressSchema>;
export type CampaignList = z.infer<typeof campaignListSchema>;
