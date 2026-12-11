import { SIGNATURE_IMAGE_MAX_BYTES, type SignatureImageType } from '../contracts/proposal-signature';

const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

const startsWith = (bytes: Buffer, signature: string, offset = 0) =>
    bytes.subarray(offset, offset + signature.length / 2).toString('hex') === signature;

/** The type the bytes really are, whatever the client declared. The database repeats this check. */
function detectImageType(bytes: Buffer): SignatureImageType | null {
    if (startsWith(bytes, '89504e470d0a1a0a')) return 'image/png';
    if (startsWith(bytes, 'ffd8ff')) return 'image/jpeg';
    if (startsWith(bytes, '52494646') && startsWith(bytes, '57454250', 8)) return 'image/webp';
    return null;
}

export function parseSignatureImage(dataUrl: string): { contentType: SignatureImageType; bytes: Buffer } | null {
    const match = DATA_URL.exec(dataUrl);
    if (!match) return null;
    const bytes = Buffer.from(match[2], 'base64');
    const contentType = detectImageType(bytes);
    if (!contentType || contentType !== match[1] || bytes.length > SIGNATURE_IMAGE_MAX_BYTES) return null;
    return { contentType, bytes };
}
