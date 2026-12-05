import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/theme';

export async function updateUserTheme(theme: 'light' | 'dark'): Promise<{ success: boolean }> {
    return callDomainApi<{ success: boolean }>(ENDPOINT, 'updateUserTheme', [theme]);
}

export async function updateOrgTheme(theme: 'light' | 'dark'): Promise<{ success: boolean }> {
    return callDomainApi<{ success: boolean }>(ENDPOINT, 'updateOrgTheme', [theme]);
}

export async function getUserTheme(): Promise<'light' | 'dark'> {
    return callDomainApi<'light' | 'dark'>(ENDPOINT, 'getUserTheme', []);
}

export async function getOrganizationTheme(): Promise<{
    theme_primary: string | null;
    theme_accent: string | null;
}> {
    return callDomainApi<{ theme_primary: string | null; theme_accent: string | null }>(
        ENDPOINT,
        'getOrganizationTheme',
        [],
    );
}
