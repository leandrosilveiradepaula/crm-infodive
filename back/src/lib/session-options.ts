import { getSessionSecret } from './session-secret';

export interface SessionData {
    userId?: string;
    organizationId?: string;
    isLoggedIn: boolean;
}

export const defaultSession: SessionData = {
    isLoggedIn: false,
};

export function getSessionOptions() {
    return {
        password: getSessionSecret(),
        cookieName: 'crm_iron_session',
        cookieOptions: {
            secure: process.env.NODE_ENV === 'production',
            httpOnly: true,
            sameSite: 'lax' as const,
        },
    };
}
