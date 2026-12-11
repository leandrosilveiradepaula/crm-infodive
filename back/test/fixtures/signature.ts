import type { SignProposalInput } from '../../src/contracts/proposal-signature';

/** The PNG file signature followed by synthetic bytes: enough for the type check. */
export const SIGNATURE_PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('synthetic')]);

export function signatureInput(image: Buffer = SIGNATURE_PNG, type = 'image/png'): SignProposalInput {
    return {
        signer_name: 'Synthetic signer', signer_email: 'signer@example.invalid', signer_company: 'Synthetic company',
        signer_title: 'Director', signature_type: 'draw', agreed_to_terms: true,
        signature_image: `data:${type};base64,${image.toString('base64')}`,
    };
}
