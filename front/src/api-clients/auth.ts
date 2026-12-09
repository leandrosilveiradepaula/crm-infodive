import { isRpcFailure, type CrmErrorCode } from '@crm/back/contracts/api-rpc';
import { MICROSOFT_AUTH_ERRORS, MICROSOFT_SIGN_IN_PATH } from '@crm/back/contracts/auth';

export type MicrosoftSignInResult =
    | { ok: true; url: string; error?: undefined; code?: undefined }
    | { ok: false; error: string; code?: CrmErrorCode; url?: undefined };

export async function signInWithMicrosoft(callbackURL = '/dashboard'): Promise<MicrosoftSignInResult> {
    const response = await fetch(MICROSOFT_SIGN_IN_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            provider: 'microsoft',
            callbackURL,
            errorCallbackURL: '/login',
            disableRedirect: true,
        }),
    });

    const payload = (await response.json().catch(() => null)) as unknown;

    if (!response.ok) {
        if (isRpcFailure(payload)) {
            return {
                ok: false,
                code: payload.error.code,
                error:
                    payload.error.code === 'CRM_RATE_LIMITED'
                        ? MICROSOFT_AUTH_ERRORS.rate_limited
                        : payload.error.message,
            };
        }
        return {
            ok: false,
            error:
                response.status === 429
                    ? MICROSOFT_AUTH_ERRORS.rate_limited
                    : MICROSOFT_AUTH_ERRORS.default,
        };
    }

    if (
        payload
        && typeof payload === 'object'
        && 'url' in payload
        && typeof payload.url === 'string'
        && payload.url.length > 0
    ) {
        return { ok: true, url: payload.url };
    }

    return { ok: false, error: MICROSOFT_AUTH_ERRORS.default };
}

export async function logout(): Promise<{ ok: boolean; redirectTo?: string }> {
    const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
    });

    const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        redirectTo?: unknown;
    } | null;

    const redirectTo =
        payload && typeof payload.redirectTo === 'string' && payload.redirectTo.length > 0
            ? payload.redirectTo
            : undefined;

    return {
        ok: response.ok,
        redirectTo,
    };
}

export async function getSessionData(): Promise<{ isLoggedIn: boolean; userId?: string }> {
    const response = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
    });

    if (!response.ok) {
        return { isLoggedIn: false };
    }

    const payload = (await response.json().catch(() => ({}))) as {
        isLoggedIn?: boolean;
        userId?: string;
    };
    return {
        isLoggedIn: !!payload.isLoggedIn,
        userId: payload.userId,
    };
}
