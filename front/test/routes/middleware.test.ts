import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { SessionData } from '@crm/back/lib/session-options';

interface SessionOptionsArg {
    password: string;
    cookieName: string;
    cookieOptions: {
        secure: boolean;
        httpOnly: boolean;
        sameSite: 'lax';
    };
}

const mocks = vi.hoisted(() => ({
    getIronSession: vi.fn<
        (request: unknown, response: unknown, options: SessionOptionsArg) => Promise<SessionData>
    >(),
}));

vi.mock('iron-session', () => ({
    getIronSession: mocks.getIronSession,
}));

import { middleware } from '@/middleware';

const TEST_SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';
const TEST_ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function buildRequest(pathname: string, init?: { headers?: Record<string, string>; cookie?: string }) {
    const headers = new Headers(init?.headers);
    if (init?.cookie) {
        headers.set('cookie', init.cookie);
    }
    return new NextRequest(`http://localhost:3000${pathname}`, { headers });
}

describe('front middleware route protection and auth header forwarding', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv('SESSION_SECRET', TEST_SESSION_SECRET);
        mocks.getIronSession.mockResolvedValue({ isLoggedIn: false });
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it.each([
        '/login',
        '/auth/callback',
        '/api/auth/sign-in/social',
        '/api/auth/callback/microsoft',
        '/api/auth/error',
        '/api/auth/logout',
        '/api/proposals/sign',
        '/proposals/public/abcdef1234567890',
        '/proposals/public/abcdef1234567890abcdef1234567890',
        '/portal/abcdef1234567890abcdef1234567890',
        '/api/proposals/public/abcdef1234567890',
        '/api/proposals/public/ABCDEF1234567890ABCDEF1234567890',
    ])('allows public route %s through without an authenticated session', async (pathname) => {
        const response = await middleware(buildRequest(pathname));

        expect(response.status).toBe(200);
        expect(response.headers.get('location')).toBeNull();
        expect(response.headers.get('x-middleware-request-x-user-id')).toBeNull();
        expect(response.headers.get('x-middleware-request-x-supabase-token')).toBeNull();
        expect(mocks.getIronSession).toHaveBeenCalledTimes(1);
        expect(mocks.getIronSession.mock.calls[0]?.[2]).toMatchObject({
            password: TEST_SESSION_SECRET,
            cookieName: 'crm_iron_session',
            cookieOptions: {
                httpOnly: true,
                sameSite: 'lax',
            },
        });
    });

    it.each([
        '/proposals/public/short123',
        '/proposals/public/zzzzzzzzzzzzzzzz',
        '/portal/abcdef1234567890',
        '/portal/zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz',
    ])('does not treat malformed public-like page path %s as public', async (pathname) => {
        const response = await middleware(buildRequest(pathname));

        expect(response.status).toBe(307);
        expect(response.headers.get('location')).toBe('http://localhost:3000/login');
    });

    it.each([
        '/api/auth/me',
        '/api/crm/pipeline',
        '/api/customers/import',
        '/api/proposals/public/short',
        '/api/proposals/public/not-a-hex-token-00',
    ])('returns HTTP 401 Unauthorized for unauthenticated API request %s', async (pathname) => {
        const response = await middleware(buildRequest(pathname));

        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: 'Unauthorized' });
    });

    it.each([
        { label: 'logged-in flag without userId', session: { isLoggedIn: true } as SessionData },
        {
            label: 'userId without logged-in flag',
            session: { isLoggedIn: false, userId: TEST_USER_ID } as SessionData,
        },
        {
            label: 'empty userId string',
            session: { isLoggedIn: true, userId: '' } as SessionData,
        },
    ])('rejects incomplete session ($label) on protected API route with 401', async ({ session }) => {
        mocks.getIronSession.mockResolvedValue(session);

        const response = await middleware(buildRequest('/api/crm/pipeline'));

        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: 'Unauthorized' });
    });

    it.each(['/dashboard', '/pipeline', '/settings', '/'])(
        'redirects unauthenticated dashboard page request %s with 307 to /login',
        async (pathname) => {
            const response = await middleware(buildRequest(pathname));

            expect(response.status).toBe(307);
            expect(response.headers.get('location')).toBe('http://localhost:3000/login');
        },
    );

    it('redirects incomplete session on page request to /login', async () => {
        mocks.getIronSession.mockResolvedValue({ isLoggedIn: true });

        const response = await middleware(buildRequest('/dashboard'));

        expect(response.status).toBe(307);
        expect(response.headers.get('location')).toBe('http://localhost:3000/login');
    });

    it('forwards X-User-Id without X-Supabase-Token when authenticated without access cookie', async () => {
        mocks.getIronSession.mockResolvedValue({
            isLoggedIn: true,
            userId: TEST_USER_ID,
            organizationId: TEST_ORG_ID,
        });

        const response = await middleware(
            buildRequest('/api/crm/pipeline', {
                headers: { 'x-user-id': 'spoofed-user-id' },
            }),
        );

        expect(response.status).toBe(200);
        expect(response.headers.get('x-middleware-request-x-user-id')).toBe(TEST_USER_ID);
        expect(response.headers.get('x-middleware-request-x-supabase-token')).toBeNull();
        const overrides = response.headers.get('x-middleware-override-headers') ?? '';
        expect(overrides.split(',')).toContain('x-user-id');
        expect(overrides.split(',')).not.toContain('x-supabase-token');
    });

    it('forwards both X-User-Id and X-Supabase-Token when crm_access_token cookie is present', async () => {
        mocks.getIronSession.mockResolvedValue({
            isLoggedIn: true,
            userId: TEST_USER_ID,
            organizationId: TEST_ORG_ID,
        });

        const response = await middleware(
            buildRequest('/dashboard', {
                cookie: 'crm_access_token=supabase-jwt-token-123; other_cookie=ignored',
            }),
        );

        expect(response.status).toBe(200);
        expect(response.headers.get('x-middleware-request-x-user-id')).toBe(TEST_USER_ID);
        expect(response.headers.get('x-middleware-request-x-supabase-token')).toBe(
            'supabase-jwt-token-123',
        );
        const overrides = response.headers.get('x-middleware-override-headers') ?? '';
        expect(overrides.split(',')).toContain('x-user-id');
        expect(overrides.split(',')).toContain('x-supabase-token');
    });

    it('fails closed when SESSION_SECRET is missing or shorter than 32 characters', async () => {
        vi.stubEnv('SESSION_SECRET', 'too-short-secret');

        await expect(middleware(buildRequest('/dashboard'))).rejects.toThrow(
            'SESSION_SECRET is not configured or shorter than 32 characters.',
        );
    });
});
