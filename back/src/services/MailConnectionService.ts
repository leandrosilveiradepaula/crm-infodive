import { createHash, randomBytes } from 'node:crypto';
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';
import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import { MICROSOFT_CALLBACK_PATH } from '../contracts/auth';
import {
    MAIL_CONNECTION_ERROR_MESSAGES,
    MAIL_REVOKE_URL,
    type MailConnectionErrorReason,
    type MailConnectionStatus,
    type MailDisconnectResult,
    type MailProfile,
} from '../contracts/mail';
import { ActorUnavailableError, withActor, type Actor, type ActorTransaction } from '../db/actor';
import { buildMailOAuthState, grantsMailAccess, isAccessTokenUsable } from '../domain/mail-consent';
import { parseMicrosoftIdTokenClaims, validateMicrosoftIdentityClaims } from '../domain/microsoft-identity';
import { roleAllowsPermission } from '../domain/permission-matrix';
import { parseMicrosoftAuthEnv } from '../lib/env';
import {
    buildMailAuthorizeUrl,
    createPkcePair,
    MailTokenError,
    requestMailToken,
    type MailTokenGrant,
    type MailTokenSet,
} from '../lib/microsoft-mail-oauth';
import { appendAuditEvent } from '../repositories/audit-events-repository';
import * as mailAccountRepository from '../repositories/mail-account-repository';

export const MAIL_INTENT_TTL_SECONDS = 600;

const intentSchema = z.strictObject({
    state: z.string(),
    verifier: z.string(),
    userId: z.string(),
    expiresAt: z.number().int(),
});

export class MailConnectionError extends Error {
    constructor(readonly reason: MailConnectionErrorReason) {
        super(MAIL_CONNECTION_ERROR_MESSAGES[reason]);
        this.name = 'MailConnectionError';
    }
}

export class MailReconnectRequiredError extends Error {
    constructor() {
        super('Reconecte sua conta Office 365.');
        this.name = 'MailReconnectRequiredError';
    }
}

export interface MailAccess {
    accessToken: string;
    /** Opaque and stable until the next connection; binds paging cursors to it. */
    connectionId: string;
    account: MailProfile;
}

export interface MailConnectionServiceDependencies {
    env?: Record<string, string | undefined>;
    runWithActor?: typeof withActor;
    repository?: mailAccountRepository.MailAccountRepository;
    appendAudit?: typeof appendAuditEvent;
    now?: () => Date;
}

function toProfile(idToken: string | null): MailProfile {
    const claims = idToken ? parseMicrosoftIdTokenClaims(idToken) : null;
    return {
        displayName: claims?.name ?? claims?.email ?? 'Conta Microsoft',
        email: claims?.email ?? null,
        userPrincipalName: null,
    };
}

export function createMailConnectionService(deps: MailConnectionServiceDependencies = {}) {
    const repository = deps.repository ?? mailAccountRepository;
    const appendAudit = deps.appendAudit ?? appendAuditEvent;
    const now = deps.now ?? (() => new Date());
    // Parsed on use so that importing the controller does not require the Microsoft settings.
    const env = () => parseMicrosoftAuthEnv(deps.env);
    const encrypt = (data: string) => symmetricEncrypt({ key: env().BETTER_AUTH_SECRET, data });
    const decrypt = (data: string) => symmetricDecrypt({ key: env().BETTER_AUTH_SECRET, data });
    const redirectUri = () => env().BETTER_AUTH_URL + MICROSOFT_CALLBACK_PATH;
    const expiryOf = (tokens: MailTokenSet) => new Date(now().getTime() + tokens.expiresInSeconds * 1000);

    function requireMailPermission(actor: Actor) {
        if (!roleAllowsPermission(actor.role, 'mail:read')) throw new CrmApiError('CRM_FORBIDDEN');
    }

    async function run<T>(actor: Actor, work: (tx: ActorTransaction) => Promise<T>): Promise<T> {
        try {
            return await (deps.runWithActor ?? withActor)(actor, work);
        } catch (error) {
            if (error instanceof ActorUnavailableError) throw new CrmApiError('CRM_UNAUTHENTICATED');
            throw error;
        }
    }

    async function openIntent(sealed: string | undefined) {
        if (!sealed) return null;
        try {
            return intentSchema.parse(JSON.parse(await decrypt(sealed)));
        } catch {
            return null;
        }
    }

    async function exchange(grant: MailTokenGrant) {
        return requestMailToken(env(), grant);
    }

    return {
        /** `intent` goes to an HttpOnly cookie; it ties the Microsoft return to this Usuário. */
        async startConnection(actor: Actor): Promise<{ url: string; intent: string }> {
            requireMailPermission(actor);
            const state = buildMailOAuthState(randomBytes(32).toString('base64url'));
            const { verifier, challenge } = createPkcePair();
            const intent = await encrypt(JSON.stringify({
                state, verifier, userId: actor.userId,
                expiresAt: now().getTime() + MAIL_INTENT_TTL_SECONDS * 1000,
            }));
            return { url: buildMailAuthorizeUrl(env(), { redirectUri: redirectUri(), state, codeChallenge: challenge }), intent };
        },

        async completeConnection(actor: Actor, input: {
            intent?: string; state: string; code?: string; error?: string;
        }): Promise<void> {
            requireMailPermission(actor);
            const intent = await openIntent(input.intent);
            if (!intent || intent.userId !== actor.userId || intent.state !== input.state
                || intent.expiresAt <= now().getTime()) throw new MailConnectionError('connection');
            if (input.error) throw new MailConnectionError('consent');
            if (!input.code) throw new MailConnectionError('connection');

            let tokens: MailTokenSet;
            try {
                tokens = await exchange({
                    grant_type: 'authorization_code', code: input.code,
                    redirect_uri: redirectUri(), code_verifier: intent.verifier,
                });
            } catch (error) {
                if (error instanceof MailTokenError) throw new MailConnectionError('connection');
                throw error;
            }
            if (!tokens.refreshToken || !grantsMailAccess(tokens.scope)) throw new MailConnectionError('consent');
            const claims = tokens.idToken ? parseMicrosoftIdTokenClaims(tokens.idToken) : null;
            const verified = validateMicrosoftIdentityClaims(claims, env().MS_TENANT_ID);
            if (!verified.ok) throw new MailConnectionError('identity');

            const stored = {
                accessToken: await encrypt(tokens.accessToken),
                refreshToken: await encrypt(tokens.refreshToken),
                idToken: tokens.idToken,
                accessTokenExpiresAt: expiryOf(tokens),
                scope: tokens.scope,
            };
            await run(actor, async (tx) => {
                const identity = await repository.findMicrosoftIdentity(tx);
                if (!identity || identity.oid.toLowerCase() !== verified.identity.oid) {
                    throw new MailConnectionError('identity');
                }
                await repository.saveMailAccount(tx, identity, stored);
                await appendAudit(tx, {
                    action: 'mail.connected', entity: 'profiles', entity_id: actor.userId,
                    before: null, after: { mail_connected: true },
                });
            });
        },

        async getStatus(actor: Actor): Promise<MailConnectionStatus> {
            requireMailPermission(actor);
            const account = await run(actor, (tx) => repository.findMailAccount(tx));
            return account?.refreshToken
                ? { connected: true, account: toProfile(account.idToken) }
                : { connected: false, account: null };
        },

        /** Returns a usable access token, renewing it when it is about to expire. */
        async getAccess(actor: Actor, options: { forceRefresh?: boolean; tx?: ActorTransaction } = {}): Promise<MailAccess> {
            requireMailPermission(actor);
            // A caller that already holds a transaction (the idempotent send) must not take a
            // second connection from the pool while it waits.
            const runHere = <T>(work: (tx: ActorTransaction) => Promise<T>) =>
                options.tx ? work(options.tx) : run(actor, work);
            const account = await runHere((tx) => repository.findMailAccount(tx));
            if (!account?.refreshToken) throw new MailReconnectRequiredError();
            const base = {
                connectionId: createHash('sha256').update(account.id).digest('hex'),
                account: toProfile(account.idToken),
            };
            if (!options.forceRefresh && account.accessToken
                && isAccessTokenUsable(account.accessTokenExpiresAt, now())) {
                return { ...base, accessToken: await decrypt(account.accessToken) };
            }

            let tokens: MailTokenSet;
            try {
                tokens = await exchange({ grant_type: 'refresh_token', refresh_token: await decrypt(account.refreshToken) });
            } catch (error) {
                if (error instanceof MailTokenError && error.rejected) throw new MailReconnectRequiredError();
                throw error;
            }
            const renewed = {
                accessToken: await encrypt(tokens.accessToken),
                accessTokenExpiresAt: expiryOf(tokens),
                ...(tokens.refreshToken ? { refreshToken: await encrypt(tokens.refreshToken) } : {}),
                ...(tokens.idToken ? { idToken: tokens.idToken } : {}),
            };
            if (!await runHere((tx) => repository.updateMailTokens(tx, account.id, renewed))) {
                throw new MailReconnectRequiredError();
            }
            return { ...base, accessToken: tokens.accessToken };
        },

        async disconnect(actor: Actor): Promise<MailDisconnectResult> {
            requireMailPermission(actor);
            await run(actor, async (tx) => {
                if (!await repository.deleteMailAccount(tx)) return;
                await appendAudit(tx, {
                    action: 'mail.disconnected', entity: 'profiles', entity_id: actor.userId,
                    before: { mail_connected: true }, after: { mail_connected: false },
                });
            });
            return { disconnected: true, revokeUrl: MAIL_REVOKE_URL };
        },
    };
}

export type MailConnectionService = ReturnType<typeof createMailConnectionService>;
