import { CrmApiError, CRM_ERRORS, type CrmErrorCode } from '../contracts/api-rpc';
import {
    BETTER_AUTH_SESSION_COOKIE_NAMES,
    LEGACY_AUTH_AND_MAIL_COOKIE_NAMES,
    MICROSOFT_CALLBACK_PATH,
    MICROSOFT_SIGN_IN_PATH,
    microsoftSocialSignInSchema,
} from '../contracts/auth';
import { isMailOAuthState } from '../domain/mail-consent';
import { logOperationalError } from '../lib/operational-telemetry';
import {
    getMicrosoftAuth,
    getMicrosoftLogoutUrl,
    type MicrosoftAuthInstance,
} from '../services/AuthService';
import { enforceLoginRateLimit } from '../services/RateLimitService';
import { createMailOAuthCallback } from './mail';

const NO_STORE_HEADER = 'private, no-store';
const AUTH_ERROR_PATH = '/api/auth/error';

export interface AuthApiDependencies {
    readonly getAuth?: () => MicrosoftAuthInstance;
    readonly enforceRateLimit?: (request: Request) => Promise<void>;
    readonly getLogoutUrl?: () => string;
    readonly mailCallback?: (request: Request) => Promise<Response>;
}

function formatClearedCookieHeader(name: string, secure: boolean): string {
    const parts = [
        `${name}=`,
        'Path=/',
        'Max-Age=0',
        'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
        'HttpOnly',
        'SameSite=Lax',
    ];
    if (secure || name.startsWith('__Secure-')) {
        parts.push('Secure');
    }
    return parts.join('; ');
}

function isOriginForbiddenForLogout(request: Request, allowedOrigin: string | null): boolean {
    const origin = request.headers.get('origin')?.trim();
    if (!origin || !allowedOrigin) {
        return false;
    }
    try {
        return new URL(origin).origin !== allowedOrigin;
    } catch {
        return true;
    }
}

function jsonError(code: CrmErrorCode, message: string = CRM_ERRORS[code].message): Response {
    return Response.json(
        { ok: false, error: { code, message } },
        {
            status: CRM_ERRORS[code].status,
            headers: { 'Cache-Control': NO_STORE_HEADER },
        },
    );
}

function withNoStore(response: Response): Response {
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', NO_STORE_HEADER);
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}

function sanitizeErrorCode(raw: string | null): string {
    if (!raw) return 'default';
    const trimmed = raw.trim().toLowerCase();
    return /^[a-z0-9_]{1,64}$/.test(trimmed) ? trimmed : 'default';
}

function redirectToLoginError(request: Request, code: string): Response {
    const target = new URL('/login', request.url);
    target.searchParams.set('error', sanitizeErrorCode(code));
    return new Response(null, {
        status: 302,
        headers: {
            Location: target.toString(),
            'Cache-Control': NO_STORE_HEADER,
        },
    });
}

async function handleMicrosoftSignIn(
    request: Request,
    getAuth: () => MicrosoftAuthInstance,
    enforceRateLimit: (request: Request) => Promise<void>,
): Promise<Response> {
    if (request.method !== 'POST') {
        return jsonError('CRM_METHOD_NOT_ALLOWED');
    }

    try {
        await enforceRateLimit(request);
    } catch (error) {
        if (error instanceof CrmApiError) {
            return jsonError(error.code, error.message);
        }
        logOperationalError('api.auth.rate_limit', error);
        return jsonError('CRM_INTERNAL');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return jsonError('CRM_VALIDATION', 'Corpo da solicitação inválido.');
    }

    const parsed = microsoftSocialSignInSchema.safeParse(body);
    if (!parsed.success) {
        return jsonError('CRM_VALIDATION', 'Parâmetros de login Microsoft inválidos.');
    }

    const payload = {
        provider: parsed.data.provider,
        callbackURL: parsed.data.callbackURL ?? '/dashboard',
        errorCallbackURL: parsed.data.errorCallbackURL ?? '/login',
        ...(parsed.data.disableRedirect !== undefined
            ? { disableRedirect: parsed.data.disableRedirect }
            : {}),
    };

    const headers = new Headers(request.headers);
    headers.set('content-type', 'application/json');
    headers.delete('content-length');

    const forwarded = new Request(request.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
    });

    try {
        const response = await getAuth().handler(forwarded);
        return withNoStore(response);
    } catch (error) {
        logOperationalError('api.auth.microsoft_sign_in', error);
        return jsonError('CRM_INTERNAL');
    }
}

async function handleMicrosoftCallback(
    request: Request,
    getAuth: () => MicrosoftAuthInstance,
): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'POST') {
        return jsonError('CRM_METHOD_NOT_ALLOWED');
    }

    try {
        const response = await getAuth().handler(request);
        return withNoStore(response);
    } catch (error) {
        logOperationalError('api.auth.microsoft_callback', error);
        return redirectToLoginError(request, 'default');
    }
}

/**
 * Single auth HTTP controller for Better Auth Microsoft Entra ID login (Story 4.1).
 *
 * Password login and password signup routes no longer exist: any unknown or
 * legacy auth path returns 404 (`CRM_NOT_FOUND`).
 */
export async function handleAuthApi(
    request: Request,
    deps: AuthApiDependencies = {},
): Promise<Response> {
    const getAuth = deps.getAuth ?? getMicrosoftAuth;
    const enforceRateLimit = deps.enforceRateLimit ?? enforceLoginRateLimit;

    const pathname = new URL(request.url).pathname.replace(/\/+$/, '') || '/';

    if (pathname === MICROSOFT_SIGN_IN_PATH) {
        return handleMicrosoftSignIn(request, getAuth, enforceRateLimit);
    }

    if (pathname === MICROSOFT_CALLBACK_PATH) {
        // The mail consent (Story 10.4) returns to the same redirect URI registered in Entra.
        if (request.method === 'GET' && isMailOAuthState(new URL(request.url).searchParams.get('state'))) {
            return (deps.mailCallback ?? createMailOAuthCallback())(request);
        }
        return handleMicrosoftCallback(request, getAuth);
    }

    if (pathname === AUTH_ERROR_PATH) {
        if (request.method !== 'GET') {
            return jsonError('CRM_METHOD_NOT_ALLOWED');
        }
        const errorParam = new URL(request.url).searchParams.get('error');
        return redirectToLoginError(request, errorParam ?? 'default');
    }

    return jsonError('CRM_NOT_FOUND');
}

/**
 * Real logout endpoint (FR-2, Story 4.2): deletes the Better Auth session row
 * from PostgreSQL, clears all session and legacy cookies with HttpOnly/SameSite,
 * and returns the tenant-scoped Microsoft Entra ID logout URL.
 */
export async function handleLogoutApi(
    request: Request,
    deps: AuthApiDependencies = {},
): Promise<Response> {
    if (request.method !== 'POST') {
        return jsonError('CRM_METHOD_NOT_ALLOWED');
    }

    const getAuth = deps.getAuth ?? getMicrosoftAuth;
    const getLogoutUrl = deps.getLogoutUrl ?? getMicrosoftLogoutUrl;

    let redirectTo: string;
    let allowedOrigin: string | null = null;
    try {
        redirectTo = getLogoutUrl();
        const postLogout = new URL(redirectTo).searchParams.get('post_logout_redirect_uri');
        allowedOrigin = postLogout ? new URL(postLogout).origin : null;
    } catch (error) {
        logOperationalError('api.auth.logout.config', error);
        return jsonError('CRM_INTERNAL');
    }

    if (isOriginForbiddenForLogout(request, allowedOrigin)) {
        return jsonError('CRM_FORBIDDEN_ORIGIN');
    }

    const secureCookies =
        (allowedOrigin?.startsWith('https://') ?? false)
        || process.env.NODE_ENV === 'production';

    const headers = new Headers({ 'Cache-Control': NO_STORE_HEADER });

    try {
        const signOutResponse = await getAuth().api.signOut({
            headers: request.headers,
            asResponse: true,
        });
        for (const cookieHeader of signOutResponse.headers.getSetCookie()) {
            headers.append('Set-Cookie', cookieHeader);
        }
    } catch (error) {
        logOperationalError('api.auth.logout', error);
        return jsonError('CRM_INTERNAL');
    }

    for (const cookieName of [
        ...BETTER_AUTH_SESSION_COOKIE_NAMES,
        ...LEGACY_AUTH_AND_MAIL_COOKIE_NAMES,
    ]) {
        headers.append('Set-Cookie', formatClearedCookieHeader(cookieName, secureCookies));
    }

    return Response.json(
        { ok: true, success: true, redirectTo },
        { status: 200, headers },
    );
}
