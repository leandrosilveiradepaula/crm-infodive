/** Mail consent rules (AD-14): separate from login, which only asks `openid profile email`. */

/** Row of `auth.account` that holds the mail tokens; the `microsoft` row belongs to login. */
export const MAIL_ACCOUNT_PROVIDER_ID = 'microsoft-mail';

/** `openid profile` only return the identity that proves which mailbox was connected. */
export const MAIL_CONSENT_SCOPES = ['openid', 'profile', 'offline_access', 'Mail.Read', 'Mail.Send'] as const;

/** Distinguishes this flow from a login on the shared redirect URI. Better Auth states have no dot. */
const MAIL_OAUTH_STATE_PREFIX = 'mail.';

const ACCESS_TOKEN_MARGIN_MS = 60_000;

export function buildMailOAuthState(nonce: string): string {
    return MAIL_OAUTH_STATE_PREFIX + nonce;
}

export function isMailOAuthState(state: string | null): boolean {
    return state?.startsWith(MAIL_OAUTH_STATE_PREFIX) ?? false;
}

/** Microsoft returns scopes bare or prefixed by the Graph resource URL. */
export function grantsMailAccess(scope: string | null | undefined): boolean {
    const granted = new Set((scope ?? '').split(/\s+/)
        .map((item) => item.toLowerCase().replace('https://graph.microsoft.com/', '')));
    return granted.has('mail.read') && granted.has('mail.send');
}

export function isAccessTokenUsable(expiresAt: Date | null, now: Date): boolean {
    return !!expiresAt && expiresAt.getTime() - now.getTime() > ACCESS_TOKEN_MARGIN_MS;
}
