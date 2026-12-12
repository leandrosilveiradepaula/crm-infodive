import { z } from 'zod';

/** Fields the Usuário may change on their own profile. Role, status and e-mail are never here. */
export const profileSelfUpdateInputSchema = z.strictObject({
    full_name: z.string().trim().min(1).max(160).optional(),
    phone: z.string().trim().max(60).optional(),
}).refine((input) => input.full_name !== undefined || input.phone !== undefined, {
    message: 'Informe ao menos um campo do perfil.',
});

export const themePreferenceSchema = z.enum(['light', 'dark']);

export type ProfileSelfUpdateInput = z.infer<typeof profileSelfUpdateInputSchema>;
export type ThemePreference = z.infer<typeof themePreferenceSchema>;
