import { z } from 'zod';

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9._:-]{1,200}$/);
export const rateLimitScopeSchema = z.enum(['login']);
export type RateLimitScope = z.infer<typeof rateLimitScopeSchema>;

/** AD-13 / NFR-3: every consumer uses these fixed windows and thresholds. */
export const RATE_LIMITS = {
    login: { limit: 10, windowSeconds: 15 * 60, key: 'ip' },
} as const satisfies Record<RateLimitScope, { limit: number; windowSeconds: number; key: 'ip' | 'token' }>;

export interface StoredRpcResponse {
    status: number;
    body: string;
}
