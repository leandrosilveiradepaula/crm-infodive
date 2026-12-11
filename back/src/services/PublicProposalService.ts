import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import { ORGANIZATION_LOGO_CONTENT_TYPES } from '../contracts/organization';
import { signatureReceiptSchema, signProposalSchema, type SignatureReceipt } from '../contracts/proposal-signature';
import { PROPOSAL_LINK_TOKEN_PATTERN, publicProposalSchema, type PublicProposal } from '../contracts/public-proposal';
import { readProposalLink, signProposalLink } from '../db/public-link';
import { toPublicProposal, type ReleasedProposal } from '../domain/public-proposal';
import { parseSignatureImage } from '../domain/signature-image';
import { logOperationalError } from '../lib/operational-telemetry';
import { numericToCents } from '../repositories/money';
import { createS3StorageBucketRepository } from '../repositories/storage-bucket-repository';

const LINK_UNAVAILABLE = 'Este link é inválido ou expirou. Peça um novo link ao seu contato comercial.';
const TOO_MANY_ACCESSES = 'Este link foi aberto muitas vezes na última hora. Tente novamente mais tarde.';
const TOO_MANY_SIGNATURES = 'Muitas tentativas de assinatura na última hora. Tente novamente mais tarde.';
const NOT_SIGNABLE = 'Esta proposta não está mais disponível para assinatura. Fale com seu contato comercial.';
const INVALID_SIGNATURE = 'Confira os dados da assinatura e aceite os termos.';
const INVALID_IMAGE = 'A assinatura deve ser uma imagem PNG, JPEG ou WEBP de até 500 KB.';

const signAnswerSchema = z.discriminatedUnion('outcome', [
    z.object({ outcome: z.literal('not_found') }),
    z.object({ outcome: z.literal('rate_limited') }),
    z.object({ outcome: z.literal('invalid') }),
    z.object({ outcome: z.literal('conflict') }),
    z.object({ outcome: z.literal('ok'), replayed: z.boolean(), signed_at: z.string(), document_hash: z.string() }),
]);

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
    sign?: typeof signProposalLink;
} = {}) {
    const read = deps.read ?? readProposalLink;
    const write = deps.sign ?? signProposalLink;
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
        /** `origin` comes from the request, never from the body. */
        async sign(token: string, input: unknown, origin: { ip: string | null; userAgent: string }): Promise<SignatureReceipt> {
            if (!PROPOSAL_LINK_TOKEN_PATTERN.test(token)) throw new CrmApiError('CRM_NOT_FOUND', LINK_UNAVAILABLE);
            const parsed = signProposalSchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', INVALID_SIGNATURE);
            const { signature_image: dataUrl, signer_name, signer_email, signer_company, signer_title, signature_type } = parsed.data;
            const image = parseSignatureImage(dataUrl);
            if (!image) throw new CrmApiError('CRM_VALIDATION', INVALID_IMAGE);
            const answer = signAnswerSchema.parse(await write(token, {
                signer_name, signer_email, signer_company, signer_title, signature_type,
                content_type: image.contentType, signer_ip: origin.ip, user_agent: origin.userAgent.slice(0, 1000),
            }, image.bytes));
            if (answer.outcome === 'not_found') throw new CrmApiError('CRM_NOT_FOUND', LINK_UNAVAILABLE);
            if (answer.outcome === 'rate_limited') throw new CrmApiError('CRM_RATE_LIMITED', TOO_MANY_SIGNATURES);
            if (answer.outcome === 'conflict') throw new CrmApiError('CRM_CONFLICT', NOT_SIGNABLE);
            if (answer.outcome === 'invalid') throw new CrmApiError('CRM_VALIDATION', INVALID_SIGNATURE);
            return signatureReceiptSchema.parse({
                signed_at: new Date(answer.signed_at).toISOString(), document_hash: answer.document_hash, replayed: answer.replayed,
            });
        },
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
