export const PUBLIC_PATHS = new Set([
    '/login',
    '/api/auth/sign-in/social',
    '/api/auth/callback/microsoft',
    '/api/auth/error',
    '/api/auth/logout',
]);

export const PUBLIC_PATTERNS = [
    // Tokens are 43 base64url characters; the hex ones are old links, which answer as expired.
    /^\/proposals\/public\/(?:[a-fA-F0-9]{16,32}|[A-Za-z0-9_-]{43})$/,
    /^\/portal\/[a-f0-9]{32}$/i,
    /^\/api\/proposals\/public\/(?:[a-fA-F0-9]{16,32}|[A-Za-z0-9_-]{43})$/,
    /^\/api\/proposals\/public\/[A-Za-z0-9_-]{43}\/signature$/,
];

export function isPublicRoute(pathname: string) {
    return PUBLIC_PATHS.has(pathname) || PUBLIC_PATTERNS.some((pattern) => pattern.test(pathname));
}
