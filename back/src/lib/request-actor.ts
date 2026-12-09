import { CrmApiError } from '../contracts/api-rpc';
import { BETTER_AUTH_SESSION_COOKIE_NAMES } from '../contracts/auth';
import {
    ActorUnavailableError,
    deleteAuthSessionByToken,
    deleteAuthSessionsByUserId,
    findMicrosoftOidByAuthUserId,
    resolveActor as defaultResolveActor,
    type Actor,
    type ActorIdentity,
    type ResolveActorOptions,
} from '../db/actor';
import { evaluateSessionLifecycle } from '../domain/session-policy';
import { getMicrosoftAuth, type MicrosoftAuthInstance } from '../services/AuthService';
import { logOperationalError } from './operational-telemetry';
import { tryGetRequestContext, type BackendRequestContext } from './request-context';

export interface RequestActorDependencies {
    readonly getAuth?: () => MicrosoftAuthInstance;
    readonly findMicrosoftOid?: (authUserId: string) => Promise<string | null>;
    readonly resolveActor?: (
        identity: ActorIdentity,
        options?: ResolveActorOptions,
    ) => Promise<Actor>;
    readonly deleteSessionByToken?: (token: string) => Promise<void>;
    readonly deleteSessionsByUserId?: (authUserId: string) => Promise<void>;
    readonly now?: () => Date;
}

function buildCookieHeaderFromContext(ctx: BackendRequestContext): string | null {
    const rawHeader = ctx.getHeader('cookie')?.trim();
    if (rawHeader) {
        return rawHeader;
    }
    const all = ctx.getAllCookies();
    if (all.length === 0) {
        return null;
    }
    return all.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

function hasBetterAuthSessionCookie(ctx: BackendRequestContext, cookieHeader: string | null): boolean {
    for (const name of BETTER_AUTH_SESSION_COOKIE_NAMES) {
        if (ctx.getCookie(name)?.trim()) {
            return true;
        }
    }
    if (!cookieHeader) {
        return false;
    }
    for (const part of cookieHeader.split(';')) {
        const eq = part.indexOf('=');
        if (eq === -1) continue;
        const name = part.slice(0, eq).trim();
        const value = part.slice(eq + 1).trim();
        if (
            value.length > 0
            && (BETTER_AUTH_SESSION_COOKIE_NAMES as readonly string[]).includes(name)
        ) {
            return true;
        }
    }
    return false;
}

function clearSessionCookies(ctx: BackendRequestContext): void {
    for (const name of BETTER_AUTH_SESSION_COOKIE_NAMES) {
        ctx.deleteCookie(name);
    }
}

/**
 * Builds the authoritative per-request Actor resolver backed by Better Auth + PostgreSQL (FR-2, AD-6, AD-16).
 *
 * - Reads the Better Auth session from the database (cookie cache disabled).
 * - Enforces both 8h idle expiration and 7d absolute lifetime.
 * - Resolves the live Actor (`profiles.status` and `profiles.role`) via `public.resolve_actor`
 *   on every request — never from cookie claims.
 * - Revokes all open sessions in `auth.session` immediately if the user was archived.
 */
export function createRequestActorResolver(deps: RequestActorDependencies = {}) {
    const getAuth = deps.getAuth ?? getMicrosoftAuth;
    const findMicrosoftOid = deps.findMicrosoftOid ?? findMicrosoftOidByAuthUserId;
    const resolveActorFn = deps.resolveActor ?? defaultResolveActor;
    const deleteSessionByToken = deps.deleteSessionByToken ?? deleteAuthSessionByToken;
    const deleteSessionsByUserId = deps.deleteSessionsByUserId ?? deleteAuthSessionsByUserId;
    const now = deps.now ?? (() => new Date());

    return async function resolveCurrentRequestActor(): Promise<Actor> {
        const ctx = tryGetRequestContext();
        if (!ctx) {
            throw new CrmApiError('CRM_UNAUTHENTICATED');
        }

        const cookieHeader = buildCookieHeaderFromContext(ctx);
        if (!hasBetterAuthSessionCookie(ctx, cookieHeader) || !cookieHeader) {
            throw new CrmApiError('CRM_UNAUTHENTICATED');
        }

        const headers = new Headers({ cookie: cookieHeader });
        const userAgent = ctx.getHeader('user-agent');
        if (userAgent) {
            headers.set('user-agent', userAgent);
        }

        let sessionResult: Awaited<ReturnType<MicrosoftAuthInstance['api']['getSession']>>;
        try {
            sessionResult = await getAuth().api.getSession({
                headers,
                query: { disableCookieCache: true },
            });
        } catch (error) {
            logOperationalError('auth.session.read', error);
            throw new CrmApiError('CRM_UNAUTHENTICATED');
        }

        const session = sessionResult?.session;
        if (!session || !session.userId || !session.token) {
            clearSessionCookies(ctx);
            throw new CrmApiError('CRM_UNAUTHENTICATED');
        }

        const lifecycle = evaluateSessionLifecycle({
            createdAt: new Date(session.createdAt),
            expiresAt: new Date(session.expiresAt),
            now: now(),
        });
        if (!lifecycle.valid) {
            await deleteSessionByToken(session.token).catch((error) => {
                logOperationalError('auth.session.expire_delete', error);
            });
            clearSessionCookies(ctx);
            throw new CrmApiError('CRM_UNAUTHENTICATED', 'Sessão expirada. Entre novamente.');
        }

        const msOid = await findMicrosoftOid(session.userId);
        if (!msOid) {
            await deleteSessionsByUserId(session.userId).catch((error) => {
                logOperationalError('auth.session.missing_oid_revoke', error);
            });
            clearSessionCookies(ctx);
            throw new CrmApiError('CRM_UNAUTHENTICATED');
        }

        try {
            return await resolveActorFn(
                {
                    authUserId: session.userId,
                    msOid,
                    email: null,
                },
                { recordLogin: false },
            );
        } catch (error) {
            if (error instanceof ActorUnavailableError) {
                // FR-2: archiving a user revokes all open sessions on the next request.
                await deleteSessionsByUserId(session.userId).catch((revokeError) => {
                    logOperationalError('auth.session.archived_revoke', revokeError);
                });
                clearSessionCookies(ctx);
                throw new CrmApiError('CRM_UNAUTHENTICATED', 'Sessão encerrada. Procure um Admin.');
            }
            logOperationalError('auth.session.resolve_actor', error);
            throw new CrmApiError('CRM_UNAUTHENTICATED');
        }
    };
}

const defaultRequireRequestActor = createRequestActorResolver();

export async function requireRequestActor(): Promise<Actor> {
    return defaultRequireRequestActor();
}
