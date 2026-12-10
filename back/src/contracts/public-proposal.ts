import { z } from 'zod';
import { itemRecurrenceSchema } from './opportunity-item';
import { proposalContentSchema } from './proposal-document';

/** 32 random bytes in base64url. */
export const PROPOSAL_LINK_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const PROPOSAL_LINK_STATUSES = ['sent', 'viewed', 'signed'] as const;

export const createProposalLinkSchema = z.strictObject({ delivery_forecast: z.iso.date().nullable() });
export const createProposalLinkArgsSchema = z.tuple([z.uuid(), createProposalLinkSchema]);

const content = proposalContentSchema.shape;

/** AD-12: what a bearer of the link receives. No cost, margin, catalog IDs or other records. */
export const publicProposalSchema = z.strictObject({
    number: z.string(),
    version: z.number().int().positive(),
    status: z.enum(PROPOSAL_LINK_STATUSES),
    allow_signature: z.boolean(),
    signed_at: z.string().nullable(),
    title: z.string(),
    deal_title: z.string(),
    customer_name: z.string(),
    created_at: z.string(),
    expires_at: z.string(),
    delivery_forecast: z.iso.date().nullable(),
    owner: z.strictObject({ name: z.string(), email: z.string() }),
    content: z.strictObject({
        activeSections: content.activeSections,
        editableTexts: content.editableTexts,
        config: z.strictObject({
            showBillingInfo: z.boolean(),
            isPriceStudy: z.boolean(),
            clientLogo: z.string().optional(),
            billingOverrides: content.config.shape.billingOverrides,
        }),
        aiSummary: content.aiSummary,
        objectives: content.objectives,
        simplifiedProductNames: content.simplifiedProductNames,
        softwareHighlights: content.softwareHighlights,
        benefitTiles: content.benefitTiles,
    }),
    items: z.array(z.strictObject({
        id: z.uuid(),
        parent_id: z.uuid().nullable(),
        distributor_id: z.uuid().nullable(),
        name: z.string(),
        sku: z.string().nullable(),
        category: z.string().nullable(),
        subcategory: z.string().nullable(),
        manufacturer: z.string().nullable(),
        description: z.string(),
        quantity: z.number().int().positive(),
        pricing_model: itemRecurrenceSchema,
        is_optional: z.boolean(),
        is_usd: z.boolean(),
        present_in_usd: z.boolean(),
        exchange_rate: z.string().nullable(),
        unit_price_cents: z.number().int().nonnegative(),
    })),
    distributors: z.array(z.strictObject({
        id: z.uuid(), name: z.string(), cnpj: z.string().nullable(), payment_terms: z.string().nullable(),
    })),
    brand: z.strictObject({
        name: z.string(), cnpj: z.string(), primary_color: z.string().nullable(), secondary_color: z.string().nullable(),
    }),
    logo_url: z.string().nullable(),
    total_cents: z.number().int().nonnegative(),
    currency: z.enum(['BRL', 'USD']),
});

export type CreateProposalLinkInput = z.infer<typeof createProposalLinkSchema>;
export type PublicProposal = z.infer<typeof publicProposalSchema>;

/** The token exists only in this answer: the database keeps its hash. */
export interface CreatedProposalLink {
    token: string;
    expires_at: string;
}
