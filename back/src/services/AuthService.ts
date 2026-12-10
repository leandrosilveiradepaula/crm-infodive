import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import type { MicrosoftEntraIDProfile } from 'better-auth/social-providers';
import { MICROSOFT_AUTH_ERRORS } from '../contracts/auth';
import {
    ActorUnavailableError,
    getBetterAuthAdapter,
    resolveActor as defaultResolveActor,
    type Actor,
    type ActorIdentity,
    type ResolveActorOptions,
} from '../db/actor';
import {
    buildMicrosoftLogoutUrl,
    parseMicrosoftIdTokenClaims,
    validateMicrosoftIdentityClaims,
} from '../domain/microsoft-identity';
import {
    clampSessionExpiresAt,
    SESSION_IDLE_TIMEOUT_SECONDS,
    SESSION_REFRESH_INTERVAL_SECONDS,
} from '../domain/session-policy';
import { parseMicrosoftAuthEnv, type MicrosoftAuthEnv } from '../lib/env';
import { logOperationalError } from '../lib/operational-telemetry';

export type ResolveActorFn = (
    identity: ActorIdentity,
    options?: ResolveActorOptions,
) => Promise<Actor>;

export interface CreateMicrosoftAuthDependencies {
    readonly env?: Record<string, string | undefined>;
    readonly database?: BetterAuthOptions['database'];
    readonly resolveActor?: ResolveActorFn;
}

function buildPlaceholderEmail(oid: string): string {
    return `${oid.toLowerCase()}@oid.microsoft.invalid`;
}

function createAuthRejection(code: keyof typeof MICROSOFT_AUTH_ERRORS): APIError {
    return new APIError('FORBIDDEN', {
        code,
        message: MICROSOFT_AUTH_ERRORS[code],
    });
}

async function resolveActiveProfileOrThrow(
    resolveActorFn: ResolveActorFn,
    identity: ActorIdentity,
    options: ResolveActorOptions,
): Promise<Actor> {
    try {
        return await resolveActorFn(identity, options);
    } catch (error) {
        if (error instanceof ActorUnavailableError) {
            throw createAuthRejection('profile_inactive');
        }
        logOperationalError('auth.microsoft.resolve_actor', error);
        throw createAuthRejection('default');
    }
}

/**
 * Configures Better Auth exclusively for Microsoft Entra ID login in the
 * Infodive tenant (FR-1, AD-6, AD-14, AD-16).
 *
 * - `tenantId` is strictly validated as a GUID (never `common`).
 * - Login scopes are restricted to `openid profile email` (no mail consent).
 * - Password login and implicit account linking are disabled.
 * - `tid` and `oid` are validated explicitly from the `id_token` in the callback,
 *   never trusting only the provider issuer.
 * - `resolve_actor` binds the first login by case-insensitive email and uses
 *   only `oid` afterwards; roles come exclusively from `public.profiles.role`.
 */
export function createMicrosoftAuth(deps: CreateMicrosoftAuthDependencies = {}) {
    const env: MicrosoftAuthEnv = parseMicrosoftAuthEnv(deps.env);
    const resolveActorFn: ResolveActorFn = deps.resolveActor ?? defaultResolveActor;
    const database = deps.database ?? getBetterAuthAdapter();
    const useSecureCookies =
        env.BETTER_AUTH_URL.startsWith('https://') || process.env.NODE_ENV === 'production';

    return betterAuth({
        secret: env.BETTER_AUTH_SECRET,
        baseURL: env.BETTER_AUTH_URL,
        basePath: '/api/auth',
        trustedOrigins: [env.BETTER_AUTH_URL],
        database,
        session: {
            expiresIn: SESSION_IDLE_TIMEOUT_SECONDS,
            updateAge: SESSION_REFRESH_INTERVAL_SECONDS,
            cookieCache: {
                enabled: false,
            },
        },
        advanced: {
            useSecureCookies,
            defaultCookieAttributes: {
                httpOnly: true,
                sameSite: 'lax',
                secure: useSecureCookies,
                path: '/',
            },
        },
        emailAndPassword: {
            enabled: false,
        },
        account: {
            accountLinking: {
                enabled: false,
            },
            encryptOAuthTokens: true,
        },
        onAPIError: {
            errorURL: `${env.BETTER_AUTH_URL}/login`,
        },
        socialProviders: {
            microsoft: {
                clientId: env.MS_CLIENT_ID,
                clientSecret: env.MS_CLIENT_SECRET,
                tenantId: env.MS_TENANT_ID,
                disableDefaultScope: true,
                scope: ['openid', 'profile', 'email'],
                disableProfilePhoto: true,
                prompt: 'select_account',
                async getUserInfo(token) {
                    if (!token.idToken) {
                        return null;
                    }
                    const claims = parseMicrosoftIdTokenClaims(token.idToken);
                    if (!claims || !claims.oid) {
                        return null;
                    }
                    const normalizedOid = claims.oid.toLowerCase();
                    // Keep the real optional `email` claim in `rawEmail` for `resolve_actor`;
                    // provide a synthetic placeholder only for Better Auth's non-null user email
                    // column so returning users whose id_token omits `email` still resolve by `oid`.
                    return {
                        user: {
                            name: claims.name ?? 'Usuário Microsoft',
                            email: claims.email ?? buildPlaceholderEmail(normalizedOid),
                            emailVerified: claims.emailVerified,
                        },
                        data: {
                            tid: claims.tid ?? '',
                            oid: normalizedOid,
                            rawEmail: claims.email,
                            name: claims.name ?? 'Usuário Microsoft',
                            email: claims.email ?? undefined,
                            email_verified: claims.emailVerified,
                        } as unknown as MicrosoftEntraIDProfile,
                    };
                },
            },
        },
        user: {
            async validateUserInfo({ user, source }) {
                if (source.method !== 'oauth' || source.oauth?.providerId !== 'microsoft') {
                    return {
                        error: 'default',
                        errorDescription: MICROSOFT_AUTH_ERRORS.default,
                    };
                }

                const validation = validateMicrosoftIdentityClaims(
                    source.oauth.profile,
                    env.MS_TENANT_ID,
                );
                if (!validation.ok) {
                    return {
                        error: validation.code,
                        errorDescription: validation.message,
                    };
                }

                // Returning sign-in: read-only pre-check before any account update or session insert.
                // `last_login_at` is recorded only when the session is actually created below.
                if (source.action === 'sign-in' && typeof user.id === 'string' && user.id.length > 0) {
                    try {
                        await resolveActorFn(
                            {
                                authUserId: user.id,
                                msOid: validation.identity.oid,
                                email: validation.identity.email,
                            },
                            { recordLogin: false },
                        );
                    } catch (error) {
                        if (error instanceof ActorUnavailableError) {
                            return {
                                error: 'profile_inactive',
                                errorDescription: MICROSOFT_AUTH_ERRORS.profile_inactive,
                            };
                        }
                        logOperationalError('auth.microsoft.validate_user_info', error);
                        return {
                            error: 'default',
                            errorDescription: MICROSOFT_AUTH_ERRORS.default,
                        };
                    }
                }
            },
        },
        databaseHooks: {
            account: {
                create: {
                    async before(account) {
                        if (account.providerId !== 'microsoft') {
                            throw createAuthRejection('default');
                        }
                        if (!account.idToken) {
                            throw createAuthRejection('tenant_missing');
                        }

                        const claims = parseMicrosoftIdTokenClaims(account.idToken);
                        const validation = validateMicrosoftIdentityClaims(claims, env.MS_TENANT_ID);
                        if (!validation.ok) {
                            throw createAuthRejection(validation.code);
                        }
                        if (account.accountId.toLowerCase() !== validation.identity.oid) {
                            throw createAuthRejection('oid_missing');
                        }

                        // First login runs inside Better Auth's user+account transaction:
                        // throwing here rolls back auth.user and leaves zero orphan auth rows.
                        await resolveActiveProfileOrThrow(
                            resolveActorFn,
                            {
                                authUserId: account.userId,
                                msOid: validation.identity.oid,
                                email: validation.identity.email,
                            },
                            { recordLogin: true },
                        );
                    },
                },
            },
            session: {
                create: {
                    async before(session, ctx) {
                        const accounts = await ctx?.context.internalAdapter.findAccounts(session.userId);
                        const msAccount = accounts?.find((item) => item.providerId === 'microsoft');
                        if (!msAccount || !msAccount.idToken) {
                            throw createAuthRejection('profile_inactive');
                        }

                        const claims = parseMicrosoftIdTokenClaims(msAccount.idToken);
                        const validation = validateMicrosoftIdentityClaims(claims, env.MS_TENANT_ID);
                        if (!validation.ok) {
                            throw createAuthRejection(validation.code);
                        }
                        if (msAccount.accountId.toLowerCase() !== validation.identity.oid) {
                            throw createAuthRejection('oid_missing');
                        }

                        // Defense in depth: confirm active profile via resolve_actor before issuing
                        // any session and record last_login_at on this confirmed login.
                        // Role is never copied to auth.session or auth.user (AD-6).
                        await resolveActiveProfileOrThrow(
                            resolveActorFn,
                            {
                                authUserId: session.userId,
                                msOid: validation.identity.oid,
                                email: validation.identity.email,
                            },
                            { recordLogin: true },
                        );
                    },
                },
                update: {
                    async before(session) {
                        if (!session.expiresAt) {
                            return;
                        }
                        const createdAt =
                            session.createdAt instanceof Date
                                ? session.createdAt
                                : typeof session.createdAt === 'string'
                                    ? new Date(session.createdAt)
                                    : null;
                        if (!createdAt || Number.isNaN(createdAt.getTime())) {
                            return;
                        }
                        const candidate =
                            session.expiresAt instanceof Date
                                ? session.expiresAt
                                : new Date(session.expiresAt);
                        if (Number.isNaN(candidate.getTime())) {
                            return false;
                        }
                        const clamped = clampSessionExpiresAt({
                            createdAt,
                            candidateExpiresAt: candidate,
                        });
                        if (Date.now() >= clamped.getTime()) {
                            return false;
                        }
                        return {
                            data: {
                                ...session,
                                expiresAt: clamped,
                            },
                        };
                    },
                },
            },
        },
    });
}

export type MicrosoftAuthInstance = ReturnType<typeof createMicrosoftAuth>;

let cachedAuthInstance: MicrosoftAuthInstance | undefined;

export function getMicrosoftAuth(): MicrosoftAuthInstance {
    return (cachedAuthInstance ??= createMicrosoftAuth());
}

export function getMicrosoftLogoutUrl(
    rawEnv: Record<string, string | undefined> = process.env,
): string {
    const env = parseMicrosoftAuthEnv(rawEnv);
    return buildMicrosoftLogoutUrl(env.MS_TENANT_ID, `${env.BETTER_AUTH_URL}/login`);
}
