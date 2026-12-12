import { z } from 'zod';
import { STORED_FILE_MAX_BYTES } from './stored-file';

import { alertThresholdFields } from "./alert-thresholds";

const shortText = z.string().trim().max(255).default('');
const brandColor = z.string().regex(/^#[0-9a-f]{6}$/i, 'Informe uma cor hexadecimal válida.').nullable().default(null);

/** The editable identity shared by settings and the future Proposal port. No bucket URLs are persisted. */
export const organizationSettingsInputSchema = z.strictObject({
    ...alertThresholdFields.partial().shape,
    name: z.string().trim().min(1, 'Informe o nome da Organização.').max(200),
    support_email: z.union([z.literal(''), z.email()]).default(''),
    cnpj: shortText,
    ie: shortText,
    street: shortText,
    number: shortText,
    complement: shortText,
    neighborhood: shortText,
    city: shortText,
    state: z.string().trim().max(2).default(''),
    zip: shortText,
    primary_color: brandColor,
    secondary_color: brandColor,
    logo_file_id: z.uuid().nullable().default(null),
    revision: z.number().int().nonnegative(),
});

export const organizationSchema = organizationSettingsInputSchema.extend({
    ...alertThresholdFields.shape,
    id: z.uuid(),
    updated_at: z.iso.datetime({ offset: true }),
    /** Read-only here: changed only by setSaleCancellation (FR-43). */
    allow_sale_cancellation: z.boolean(),
});

export const ORGANIZATION_LOGO_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export const organizationLogoUploadInputSchema = z.strictObject({
    file_name: z.string().trim().min(1).max(255),
    content_type: z.enum(ORGANIZATION_LOGO_CONTENT_TYPES),
    size_bytes: z.number().int().min(1).max(STORED_FILE_MAX_BYTES),
});

export const organizationReadArgsSchema = z.tuple([]);
export const organizationSaveArgsSchema = z.tuple([organizationSettingsInputSchema]);
export const organizationLogoUploadArgsSchema = z.tuple([organizationLogoUploadInputSchema]);
export const saleCancellationSettingSchema = z.strictObject({ enabled: z.boolean() });
export const saleCancellationSettingArgsSchema = z.tuple([saleCancellationSettingSchema]);
export const organizationLogoConfirmArgsSchema = z.tuple([z.strictObject({ file_id: z.uuid() })]);

export type Organization = z.infer<typeof organizationSchema>;
export type OrganizationSettingsInput = z.infer<typeof organizationSettingsInputSchema>;
export type SaleCancellationSetting = z.infer<typeof saleCancellationSettingSchema>;
export type OrganizationLogoUploadInput = z.infer<typeof organizationLogoUploadInputSchema>;
