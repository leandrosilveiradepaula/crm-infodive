export const PUBLIC_PATHS = new Set([
    '/login',
    '/api/auth/sign-in/social',
    '/api/auth/callback/microsoft',
    '/api/auth/error',
    '/api/auth/logout',
]);

export function isPublicRoute(pathname: string) {
    return PUBLIC_PATHS.has(pathname);
}
