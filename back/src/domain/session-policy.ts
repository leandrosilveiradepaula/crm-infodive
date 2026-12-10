/**
 * Pure session expiration policy (FR-2, Story 4.2).
 *
 * - Idle timeout: 8 hours without activity.
 * - Absolute lifetime: 7 days maximum from session creation, regardless of activity.
 * - Sliding refresh interval: 5 minutes, always clamped to the 7-day ceiling.
 */
export const SESSION_IDLE_TIMEOUT_SECONDS = 8 * 60 * 60;
export const SESSION_ABSOLUTE_MAX_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_REFRESH_INTERVAL_SECONDS = 5 * 60;

export const SESSION_IDLE_TIMEOUT_MS = SESSION_IDLE_TIMEOUT_SECONDS * 1000;
export const SESSION_ABSOLUTE_MAX_MS = SESSION_ABSOLUTE_MAX_SECONDS * 1000;

export type SessionExpirationReason = 'idle_expired' | 'absolute_expired';

export type SessionLifecycleResult =
    | { readonly valid: true; readonly effectiveExpiresAt: Date }
    | { readonly valid: false; readonly reason: SessionExpirationReason };

export function evaluateSessionLifecycle(input: {
    readonly createdAt: Date;
    readonly expiresAt: Date;
    readonly now: Date;
}): SessionLifecycleResult {
    const createdMs = input.createdAt.getTime();
    const expiresMs = input.expiresAt.getTime();
    const nowMs = input.now.getTime();

    if (!Number.isFinite(createdMs) || !Number.isFinite(expiresMs) || !Number.isFinite(nowMs)) {
        return { valid: false, reason: 'idle_expired' };
    }

    const absoluteExpiresMs = createdMs + SESSION_ABSOLUTE_MAX_MS;
    if (nowMs >= absoluteExpiresMs) {
        return { valid: false, reason: 'absolute_expired' };
    }

    if (nowMs >= expiresMs) {
        return { valid: false, reason: 'idle_expired' };
    }

    return {
        valid: true,
        effectiveExpiresAt: new Date(Math.min(expiresMs, absoluteExpiresMs)),
    };
}

export function clampSessionExpiresAt(input: {
    readonly createdAt: Date;
    readonly candidateExpiresAt: Date;
}): Date {
    const absoluteExpiresMs = input.createdAt.getTime() + SESSION_ABSOLUTE_MAX_MS;
    return new Date(Math.min(input.candidateExpiresAt.getTime(), absoluteExpiresMs));
}
