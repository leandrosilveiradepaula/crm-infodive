import { CrmApiError } from '../contracts/api-rpc';
import type { ThemePreference } from '../contracts/profile-self-service';
import { requireRequestActor } from '../lib/request-actor';
import { logOperationalError } from '../lib/operational-telemetry';
import { createProfileSelfService } from './ProfileSelfService';

const profileSelf = createProfileSelfService();

export async function updateUserTheme(theme: 'light' | 'dark') {
    return profileSelf.setThemePreference(await requireRequestActor(), theme);
}

export async function updateOrgTheme(_theme: 'light' | 'dark') {
    void _theme;
    throw new CrmApiError('CRM_VALIDATION', 'O modo claro ou escuro é uma preferência individual.');
}

/** Read by the root layout before any session exists, so a missing actor means the default theme. */
export async function getUserTheme(): Promise<ThemePreference> {
    const actor = await requireRequestActor().catch(() => null);
    if (!actor) return 'light';
    return (await profileSelf.getThemePreference(actor)) ?? 'light';
}

export async function getOrganizationTheme() {
    const actor = await requireRequestActor().catch(() => null);
    if (!actor) return { theme_primary: null, theme_accent: null };
    try {
        return await profileSelf.getOrganizationBrand(actor);
    } catch (error) {
        logOperationalError('actions.theme.get_org', error);
        return { theme_primary: null, theme_accent: null };
    }
}
