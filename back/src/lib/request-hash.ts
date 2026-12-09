import { createHmac } from 'node:crypto';
import { CrmApiError } from '../contracts/api-rpc';

/** Domain separation prevents correlation between keys, bodies, IPs and tokens. */
export function hashRequestIdentifier(secret: string, purpose: string, value: string): string {
    return createHmac('sha256', secret).update(JSON.stringify([purpose, value])).digest('hex');
}

async function canonicalValue(value: unknown): Promise<unknown> {
    if (value instanceof FormData) {
        const entries = await Promise.all([...value].map(async ([key, entry]) => {
            if (typeof entry === 'string') return [key, { text: entry }];
            return [key, { file: entry.name, type: entry.type,
                bytes: Buffer.from(await entry.arrayBuffer()).toString('base64') }];
        }));
        // Field order is significant for repeated form fields, like array order.
        return ['form', entries];
    }
    if (Array.isArray(value)) return ['array', await Promise.all(value.map(canonicalValue))];
    if (value !== null && typeof value === 'object') {
        return ['object', await Promise.all(Object.keys(value).sort().map(async (key) =>
            [key, await canonicalValue((value as Record<string, unknown>)[key])]))];
    }
    if (value === null || typeof value === 'string' || typeof value === 'boolean'
        || (typeof value === 'number' && Number.isFinite(value))) return value;
    throw new CrmApiError('CRM_VALIDATION');
}

/** Hash transport arguments before schema transforms; multipart boundaries and
 * object property ordering do not create different logical requests. */
export async function hashRpcArguments(secret: string, args: unknown[]): Promise<string> {
    return hashRequestIdentifier(secret, 'rpc-body', JSON.stringify(await canonicalValue(args)));
}
