import { CrmApiError } from '../contracts/api-rpc';
import { profileSelfUpdateInputSchema, themePreferenceSchema, type ThemePreference } from '../contracts/profile-self-service';
import { withActor, type Actor } from '../db/actor';
import { findOrganization } from '../repositories/organizations-repository';
import { findThemePreference, updateOwnProfile, updateThemePreference } from '../repositories/profiles-repository';

/**
 * The Usuário edits only their own profile: name, phone and theme preference.
 * The actor identifies the profile, so no permission matrix entry is needed.
 */
export function createProfileSelfService(deps: { runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;

    async function updateMyProfile(actor: Actor, rawInput: unknown) {
        const parsed = profileSelfUpdateInputSchema.safeParse(rawInput);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        const changes = {
            ...(parsed.data.full_name !== undefined ? { name: parsed.data.full_name } : {}),
            ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        };
        await runWithActor(actor, (tx) => updateOwnProfile(tx, actor.userId, changes));
        return { success: true as const };
    }

    async function getThemePreference(actor: Actor): Promise<ThemePreference | null> {
        return runWithActor(actor, (tx) => findThemePreference(tx, actor.userId));
    }

    async function setThemePreference(actor: Actor, rawTheme: unknown) {
        const parsed = themePreferenceSchema.safeParse(rawTheme);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', 'O modo claro ou escuro é inválido.');
        await runWithActor(actor, (tx) => updateThemePreference(tx, actor.userId, parsed.data));
        return { success: true as const };
    }

    async function getOrganizationBrand(actor: Actor) {
        const organization = await runWithActor(actor, findOrganization);
        return { theme_primary: organization.primary_color ?? null, theme_accent: organization.secondary_color ?? null };
    }

    return { updateMyProfile, getThemePreference, setThemePreference, getOrganizationBrand };
}
