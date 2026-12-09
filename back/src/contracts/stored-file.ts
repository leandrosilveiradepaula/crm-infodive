import { z } from 'zod';

/** Tamanho máximo por arquivo enviado ao bucket privado (25 MB). */
export const STORED_FILE_MAX_BYTES = 25 * 1024 * 1024;

/** Validade fixa das URLs pré-assinadas de upload e download (AD-11: 5 minutos). */
export const STORED_FILE_PRESIGNED_TTL_SECONDS = 300;

export const STORED_FILE_ENTITY_TYPES = [
    'account',
    'deal',
    'proposal',
    'sales_order',
    'organization',
] as const;

export const STORED_FILE_STATUSES = ['pending', 'active', 'deleted'] as const;

export const STORED_FILE_ALLOWED_MIME_TYPES = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/xml',
    'text/xml',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'text/csv',
] as const;

export type StoredFileEntityType = (typeof STORED_FILE_ENTITY_TYPES)[number];
export type StoredFileStatus = (typeof STORED_FILE_STATUSES)[number];
export type StoredFileAllowedMimeType = (typeof STORED_FILE_ALLOWED_MIME_TYPES)[number];

const allowedMimeTypeSchema = z.enum(STORED_FILE_ALLOWED_MIME_TYPES, {
    error: () => 'Tipo de arquivo não permitido.',
});

/**
 * Entrada estrita para solicitar URL pré-assinada de upload (AD-8 / AD-11).
 * organization_id, uploaded_by e object_key nunca vêm do cliente.
 */
export const authorizeFileUploadInputSchema = z.strictObject({
    entity_type: z.enum(STORED_FILE_ENTITY_TYPES),
    entity_id: z.uuid(),
    category: z.string().trim().min(1).max(60).regex(/^[a-z][a-z0-9_]*$/).default('outro'),
    file_name: z.string().trim().min(1).max(255),
    content_type: allowedMimeTypeSchema,
    size_bytes: z.number().int().min(1).max(STORED_FILE_MAX_BYTES),
});

export const confirmFileUploadInputSchema = z.strictObject({
    file_id: z.uuid(),
});

export const authorizeFileDownloadInputSchema = z.strictObject({
    file_id: z.uuid(),
});

export const deleteStoredFileInputSchema = z.strictObject({
    file_id: z.uuid(),
});

export const storedFileSchema = z.strictObject({
    id: z.uuid(),
    organization_id: z.uuid(),
    uploaded_by: z.uuid(),
    entity_type: z.enum(STORED_FILE_ENTITY_TYPES),
    entity_id: z.uuid(),
    category: z.string().min(1).max(60),
    file_name: z.string().min(1).max(255),
    object_key: z.string().min(1),
    content_type: allowedMimeTypeSchema,
    size_bytes: z.number().int().min(1).max(STORED_FILE_MAX_BYTES),
    status: z.enum(STORED_FILE_STATUSES),
    deleted_at: z.iso.datetime({ offset: true }).nullable(),
    deleted_by: z.uuid().nullable(),
    created_at: z.iso.datetime({ offset: true }),
    updated_at: z.iso.datetime({ offset: true }),
});

export const presignedUploadGrantSchema = z.strictObject({
    file: storedFileSchema,
    upload_url: z.url(),
    method: z.literal('PUT'),
    expires_in_seconds: z.literal(STORED_FILE_PRESIGNED_TTL_SECONDS),
    required_headers: z.strictObject({
        'content-type': allowedMimeTypeSchema,
        'content-length': z.string().regex(/^\d+$/),
    }),
});

export const presignedDownloadGrantSchema = z.strictObject({
    file_id: z.uuid(),
    download_url: z.url(),
    method: z.literal('GET'),
    expires_in_seconds: z.literal(STORED_FILE_PRESIGNED_TTL_SECONDS),
});

export type AuthorizeFileUploadInput = z.infer<typeof authorizeFileUploadInputSchema>;
export type ConfirmFileUploadInput = z.infer<typeof confirmFileUploadInputSchema>;
export type AuthorizeFileDownloadInput = z.infer<typeof authorizeFileDownloadInputSchema>;
export type DeleteStoredFileInput = z.infer<typeof deleteStoredFileInputSchema>;
export type StoredFileRecord = z.infer<typeof storedFileSchema>;
export type PresignedUploadGrant = z.infer<typeof presignedUploadGrantSchema>;
export type PresignedDownloadGrant = z.infer<typeof presignedDownloadGrantSchema>;
