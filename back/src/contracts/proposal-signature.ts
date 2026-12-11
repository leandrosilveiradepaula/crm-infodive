import { z } from 'zod';

export const SIGNATURE_METHODS = ['draw', 'type', 'upload'] as const;
export const SIGNATURE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
/** The image is kept in the database: the public link has no access to the bucket. */
export const SIGNATURE_IMAGE_MAX_BYTES = 500 * 1024;
/** Base64 of the largest image plus the other fields. */
export const SIGNATURE_REQUEST_MAX_BYTES = 700 * 1024;

export const signProposalSchema = z.strictObject({
    signer_name: z.string().trim().min(1).max(250),
    signer_email: z.string().trim().toLowerCase().max(320).pipe(z.email()),
    signer_company: z.string().trim().max(500),
    signer_title: z.string().trim().max(250),
    signature_type: z.enum(SIGNATURE_METHODS),
    /** Data URL of the drawn, typed or uploaded signature. */
    signature_image: z.string().max(SIGNATURE_REQUEST_MAX_BYTES),
    agreed_to_terms: z.literal(true),
});

export type SignProposalInput = z.input<typeof signProposalSchema>;
export type SignatureMethod = typeof SIGNATURE_METHODS[number];
export type SignatureImageType = typeof SIGNATURE_IMAGE_TYPES[number];

/** Public answer of a signature: nothing about who signed. */
export const signatureReceiptSchema = z.strictObject({
    signed_at: z.string(),
    document_hash: z.string().regex(/^[a-f0-9]{64}$/),
    replayed: z.boolean(),
});
export type SignatureReceipt = z.infer<typeof signatureReceiptSchema>;
