import { cookies, headers } from 'next/headers';
import {
    runWithRequestContext,
    tryGetRequestContext,
    type BackendRequestContext,
    type CookieWriteOptions,
    type RequestCookie,
} from '@crm/back/lib/request-context';

function parseCookieHeader(header: string | null): RequestCookie[] {
    if (!header) return [];
    const parsed: RequestCookie[] = [];
    for (const part of header.split(';')) {
        const eq = part.indexOf('=');
        if (eq === -1) continue;
        const name = part.slice(0, eq).trim();
        if (!name) continue;
        const raw = part.slice(eq + 1).trim();
        try {
            parsed.push({ name, value: decodeURIComponent(raw) });
        } catch {
            parsed.push({ name, value: raw });
        }
    }
    return parsed;
}

function createRequestFallbackContext(request?: Request): BackendRequestContext {
    const cookieMap = new Map<string, string>();
    for (const item of parseCookieHeader(request?.headers.get('cookie') ?? null)) {
        cookieMap.set(item.name, item.value);
    }

    return {
        getCookie(name: string) {
            return cookieMap.get(name);
        },
        setCookie(name: string, value: string) {
            cookieMap.set(name, value);
        },
        deleteCookie(name: string) {
            cookieMap.delete(name);
        },
        getAllCookies() {
            return Array.from(cookieMap.entries()).map(([name, value]) => ({ name, value }));
        },
        getHeader(name: string) {
            return request?.headers.get(name) ?? undefined;
        },
    };
}

export async function runWithNextContext<T>(
    fn: () => Promise<T>,
    request?: Request,
): Promise<T> {
    if (tryGetRequestContext()) {
        return fn();
    }

    try {
        const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);

        const ctx: BackendRequestContext = {
            getCookie(name: string) {
                return cookieStore.get(name)?.value;
            },
            setCookie(name: string, value: string, options?: CookieWriteOptions) {
                try {
                    cookieStore.set(name, value, options);
                } catch {
                    // Server Components expose a read-only cookie store.
                }
            },
            deleteCookie(name: string) {
                try {
                    cookieStore.delete(name);
                } catch {
                    // Server Components expose a read-only cookie store.
                }
            },
            getAllCookies() {
                return cookieStore.getAll().map((cookie) => ({
                    name: cookie.name,
                    value: cookie.value,
                }));
            },
            getHeader(name: string) {
                return headerStore.get(name) ?? undefined;
            },
        };

        return runWithRequestContext(ctx, fn);
    } catch (error: unknown) {
        const digest =
            error && typeof error === 'object' && 'digest' in error
                ? String((error as { digest?: unknown }).digest ?? '')
                : '';
        if (digest === 'DYNAMIC_SERVER_USAGE' || digest.startsWith('NEXT_')) {
            throw error;
        }
        return runWithRequestContext(createRequestFallbackContext(request), fn);
    }
}
