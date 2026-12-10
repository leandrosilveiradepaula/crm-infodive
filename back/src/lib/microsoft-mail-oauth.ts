import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { MAIL_CONSENT_SCOPES } from '../domain/mail-consent';
import type { MicrosoftAuthEnv } from './env';
import { logOperationalError } from './operational-telemetry';

const tokenResponseSchema = z.object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1).optional(),
    id_token: z.string().min(1).optional(),
    expires_in: z.coerce.number().int().positive(),
    scope: z.string().optional(),
});

export interface MailTokenSet {
    accessToken: string;
    refreshToken: string | null;
    idToken: string | null;
    expiresInSeconds: number;
    scope: string | null;
}

export type MailTokenGrant =
    | { grant_type: 'authorization_code'; code: string; redirect_uri: string; code_verifier: string }
    | { grant_type: 'refresh_token'; refresh_token: string };

/** `rejected` means only a new consent fixes it; otherwise trying later may work. */
export class MailTokenError extends Error {
    constructor(readonly rejected: boolean) {
        super('Microsoft token request failed');
        this.name = 'MailTokenError';
    }
}

const authority = (env: MicrosoftAuthEnv) => `https://login.microsoftonline.com/${env.MS_TENANT_ID}/oauth2/v2.0`;

export function createPkcePair() {
    const verifier = randomBytes(32).toString('base64url');
    return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function buildMailAuthorizeUrl(env: MicrosoftAuthEnv, input: {
    redirectUri: string; state: string; codeChallenge: string;
}): string {
    const url = new URL(`${authority(env)}/authorize`);
    url.search = new URLSearchParams({
        client_id: env.MS_CLIENT_ID,
        response_type: 'code',
        response_mode: 'query',
        redirect_uri: input.redirectUri,
        scope: MAIL_CONSENT_SCOPES.join(' '),
        state: input.state,
        code_challenge: input.codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
    }).toString();
    return url.toString();
}

/** The provider body is never logged: it can carry tokens or personal data. */
export async function requestMailToken(env: MicrosoftAuthEnv, grant: MailTokenGrant): Promise<MailTokenSet> {
    let response: Response;
    let body: unknown;
    try {
        response = await fetch(`${authority(env)}/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: env.MS_CLIENT_ID,
                client_secret: env.MS_CLIENT_SECRET,
                scope: MAIL_CONSENT_SCOPES.join(' '),
                ...grant,
            }).toString(),
            cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000),
        });
        body = await response.json();
    } catch (error) {
        logOperationalError('lib.microsoft_mail.token_unreachable', error);
        throw new MailTokenError(false);
    }
    if (!response.ok) {
        logOperationalError('lib.microsoft_mail.token_refused');
        const code = z.object({ error: z.string() }).safeParse(body).data?.error;
        throw new MailTokenError(code === 'invalid_grant' || code === 'interaction_required');
    }
    const parsed = tokenResponseSchema.safeParse(body);
    if (!parsed.success) {
        logOperationalError('lib.microsoft_mail.token_invalid');
        throw new MailTokenError(false);
    }
    return {
        accessToken: parsed.data.access_token,
        refreshToken: parsed.data.refresh_token ?? null,
        idToken: parsed.data.id_token ?? null,
        expiresInSeconds: parsed.data.expires_in,
        scope: parsed.data.scope ?? null,
    };
}
