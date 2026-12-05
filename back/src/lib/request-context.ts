import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestCookie {
    name: string;
    value: string;
}

export interface CookieWriteOptions {
    domain?: string;
    expires?: Date | number;
    httpOnly?: boolean;
    maxAge?: number;
    partitioned?: boolean;
    path?: string;
    priority?: 'low' | 'medium' | 'high';
    sameSite?: boolean | 'lax' | 'strict' | 'none';
    secure?: boolean;
}

export interface BackendRequestContext {
    getCookie(name: string): string | undefined;
    setCookie(name: string, value: string, options?: CookieWriteOptions): void;
    deleteCookie(name: string): void;
    getAllCookies(): RequestCookie[];
    getHeader(name: string): string | undefined;
}

const requestContextStorage = new AsyncLocalStorage<BackendRequestContext>();

export function runWithRequestContext<T>(ctx: BackendRequestContext, fn: () => T): T {
    return requestContextStorage.run(ctx, fn);
}

export function tryGetRequestContext(): BackendRequestContext | undefined {
    return requestContextStorage.getStore();
}

export function getRequestContext(): BackendRequestContext {
    const ctx = requestContextStorage.getStore();
    if (!ctx) {
        throw new Error('Request context is not initialized.');
    }
    return ctx;
}
