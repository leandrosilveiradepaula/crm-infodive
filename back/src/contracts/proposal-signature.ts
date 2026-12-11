/** Formato da assinatura gravada no histórico (13.1 retirou a assinatura online). */
export const SIGNATURE_METHODS = ['draw', 'type', 'upload'] as const;
export const SIGNATURE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export type SignatureMethod = typeof SIGNATURE_METHODS[number];
export type SignatureImageType = typeof SIGNATURE_IMAGE_TYPES[number];
