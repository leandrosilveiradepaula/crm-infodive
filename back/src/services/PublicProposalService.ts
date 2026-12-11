import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import { ORGANIZATION_LOGO_CONTENT_TYPES } from '../contracts/organization';
import { PROPOSAL_LINK_TOKEN_PATTERN, publicProposalSchema, type PublicProposal } from '../contracts/public-proposal';
import { readProposalLink } from '../db/public-link';
import { toPublicProposal, type ReleasedProposal } from '../domain/public-proposal';
import { logOperationalError } from '../lib/operational-telemetry';
import { numericToCents } from '../repositories/money';
import { createS3StorageBucketRepository } from '../repositories/storage-bucket-repository';

const LINK_UNAVAILABLE = 'Este link é inválido ou expirou. Peça um novo link ao seu contato comercial.';
const TOO_MANY_ACCESSES = 'Este link foi aberto muitas vezes na última hora. Tente novamente mais tarde.';

const logoSchema = z.object({ object_key: z.string().min(1), content_type: z.enum(ORGANIZATION_LOGO_CONTENT_TYPES) });
const answerSchema = z.discriminatedUnion('outcome', [
    z.object({ outcome: z.literal('not_found') }),
    z.object({ outcome: z.literal('rate_limited') }),
    z.object({ outcome: z.literal('ok'), proposal: z.looseObject({ total: z.string(), logo: logoSchema.nullable() }) }),
]);

type Logo = z.infer<typeof logoSchema>;

/** Short-lived URL of the logo; the object key starts with the Organization ID (AD-11). */
async function presignLogo(logo: Logo): Promise<string> {
    const bucket = createS3StorageBucketRepository();
    try {
        const grant = await bucket.createPresignedDownloadUrl({
            organizationId: logo.object_key.split('/')[0], objectKey: logo.object_key,
            fileName: 'logo', contentType: logo.content_type,
        });
        return grant.url;
    } finally {
        bucket.close();
    }
}

export function createPublicProposalService(deps: {
    read?: (token: string) => Promise<unknown>;
    logoUrl?: (logo: Logo) => Promise<string>;
} = {}) {
    const read = deps.read ?? readProposalLink;
    const logoUrl = deps.logoUrl ?? presignLogo;

    /** A missing logo never blocks the Proposal. */
    async function optionalLogoUrl(logo: Logo | null): Promise<string | null> {
        if (!logo) return null;
        try {
            return await logoUrl(logo);
        } catch (error) {
            logOperationalError('service.public_proposal.logo', error);
            return null;
        }
    }

    return {
        async read(token: string): Promise<PublicProposal> {
            if (!PROPOSAL_LINK_TOKEN_PATTERN.test(token)) throw new CrmApiError('CRM_NOT_FOUND', LINK_UNAVAILABLE);
            const answer = answerSchema.parse(await read(token));
            if (answer.outcome === 'rate_limited') throw new CrmApiError('CRM_RATE_LIMITED', TOO_MANY_ACCESSES);
            if (answer.outcome === 'not_found') throw new CrmApiError('CRM_NOT_FOUND', LINK_UNAVAILABLE);
            const { total, logo, ...proposal } = answer.proposal;
            const released = { ...proposal, total_cents: numericToCents(total) } as unknown as ReleasedProposal;
            // The strict parse is the last check of what leaves the server.
            return publicProposalSchema.parse(toPublicProposal(released, await optionalLogoUrl(logo)));
        },
    };
}
