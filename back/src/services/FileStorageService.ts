import { randomUUID } from 'node:crypto';
import { CrmApiError } from '../contracts/api-rpc';
import {
    authorizeFileDownloadInputSchema,
    authorizeFileUploadInputSchema,
    confirmFileUploadInputSchema,
    deleteStoredFileInputSchema,
    type PresignedDownloadGrant,
    type PresignedUploadGrant,
    type StoredFileAllowedMimeType,
    type StoredFileEntityType,
    type StoredFileRecord,
} from '../contracts/stored-file';
import {
    buildStoredFileObjectKey,
    canPerformFileAction,
    isObjectKeyInOrganization,
    verifyUploadedObjectMetadata,
    type FileAction,
    type FileActorContext,
} from '../domain/file-access';
import type { StorageBucketPort } from '../repositories/storage-bucket-repository';
import type { PermissionTarget } from '../domain/permission-matrix';

export interface StoredFileCreateInput {
    readonly id: string;
    readonly entityType: StoredFileEntityType;
    readonly entityId: string;
    readonly category: string;
    readonly fileName: string;
    readonly objectKey: string;
    readonly contentType: StoredFileAllowedMimeType;
    readonly sizeBytes: number;
}

export type SoftDeleteResult =
    | { readonly outcome: 'deleted'; readonly file: StoredFileRecord }
    | { readonly outcome: 'not_found' }
    | { readonly outcome: 'forbidden' };

export interface StoredFilesStorePort<TActor extends FileActorContext = FileActorContext> {
    createPendingFile(actor: TActor, input: StoredFileCreateInput): Promise<StoredFileRecord>;
    findFileById(actor: TActor, fileId: string): Promise<StoredFileRecord | null>;
    activatePendingFile(actor: TActor, fileId: string): Promise<StoredFileRecord | null>;
    softDeleteFile(
        actor: TActor,
        fileId: string,
        canDelete: (file: StoredFileRecord) => boolean | Promise<boolean>,
    ): Promise<SoftDeleteResult>;
}

export type FileAuthorizationHook<TActor extends FileActorContext = FileActorContext> = (
    actor: TActor,
    action: FileAction,
    file?: StoredFileRecord,
) => boolean | Promise<boolean>;

export interface FileOperationOptions<TActor extends FileActorContext = FileActorContext> {
    readonly authorize?: FileAuthorizationHook<TActor>;
}

/**
 * Serviço de arquivos privados no bucket S3 (AD-11).
 * Autoriza antes de emitir qualquer URL pré-assinada de 5 minutos, valida
 * o objeto via HEAD antes de ativar o registro e aplica exclusão lógica no banco.
 */
export function createFileStorageService<TActor extends FileActorContext = FileActorContext>(deps: {
    readonly bucket: StorageBucketPort;
    readonly store: StoredFilesStorePort<TActor>;
    readonly generateId?: () => string;
    /** Query the parent in the actor organization. Missing scoped parents fail closed until their domain is ported. */
    readonly resolveParent?: (actor: TActor, entityType: StoredFileEntityType, entityId: string) => Promise<PermissionTarget | null>;
}) {
    const generateId = deps.generateId ?? randomUUID;

    async function assertAuthorized(
        actor: TActor,
        action: FileAction,
        options?: FileOperationOptions<TActor>,
        file?: StoredFileRecord,
        entity?: { entity_type: StoredFileEntityType; entity_id: string },
    ): Promise<void> {
        const parentEntity = file ?? entity;
        const parent = parentEntity && deps.resolveParent
            ? await deps.resolveParent(actor, parentEntity.entity_type, parentEntity.entity_id) : undefined;
        if (parent === null) throw new CrmApiError('CRM_FORBIDDEN');
        const baseAllowed = canPerformFileAction(
            actor,
            action,
            parentEntity ? { organizationId: file?.organization_id ?? actor.organizationId, entityType: parentEntity.entity_type, parent } : undefined,
        );
        if (!baseAllowed) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        if (options?.authorize) {
            const customAllowed = await options.authorize(actor, action, file);
            if (!customAllowed) {
                throw new CrmApiError('CRM_FORBIDDEN');
            }
        }
    }

    async function authorizeUpload(
        actor: TActor,
        rawInput: unknown,
        options?: FileOperationOptions<TActor>,
    ): Promise<PresignedUploadGrant> {
        const parsed = authorizeFileUploadInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }

        await assertAuthorized(actor, 'upload', options, undefined, parsed.data);

        const input = parsed.data;
        const fileId = generateId();
        const objectKey = buildStoredFileObjectKey({
            organizationId: actor.organizationId,
            entityType: input.entity_type,
            entityId: input.entity_id,
            fileId,
            fileName: input.file_name,
        });

        const file = await deps.store.createPendingFile(actor, {
            id: fileId,
            entityType: input.entity_type,
            entityId: input.entity_id,
            category: input.category,
            fileName: input.file_name,
            objectKey,
            contentType: input.content_type,
            sizeBytes: input.size_bytes,
        });

        const grant = await deps.bucket.createPresignedUploadUrl({
            organizationId: actor.organizationId,
            objectKey: file.object_key,
            contentType: file.content_type,
            sizeBytes: file.size_bytes,
        });

        return {
            file,
            upload_url: grant.url,
            method: grant.method,
            expires_in_seconds: grant.expiresInSeconds,
            required_headers: grant.requiredHeaders,
        };
    }

    async function confirmUpload(
        actor: TActor,
        rawInput: unknown,
        options?: FileOperationOptions<TActor>,
    ): Promise<StoredFileRecord> {
        const parsed = confirmFileUploadInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }

        await assertAuthorized(actor, 'upload', options);

        const existing = await deps.store.findFileById(actor, parsed.data.file_id);
        if (!existing || existing.organization_id !== actor.organizationId || existing.status === 'deleted') {
            throw new CrmApiError('CRM_NOT_FOUND', 'Arquivo não encontrado.');
        }

        await assertAuthorized(actor, 'upload', options, existing);

        if (existing.status !== 'pending') {
            throw new CrmApiError('CRM_CONFLICT', 'O envio deste arquivo já foi confirmado.');
        }

        if (!isObjectKeyInOrganization(existing.object_key, actor.organizationId)) {
            throw new CrmApiError('CRM_FORBIDDEN', 'Chave do objeto fora do escopo da Organização.');
        }

        const head = await deps.bucket.headObject({
            organizationId: actor.organizationId,
            objectKey: existing.object_key,
        });

        const verification = verifyUploadedObjectMetadata(
            { contentType: existing.content_type, sizeBytes: existing.size_bytes },
            head,
        );
        if (!verification.ok) {
            throw new CrmApiError('CRM_VALIDATION', verification.reason);
        }

        const activated = await deps.store.activatePendingFile(actor, existing.id);
        if (!activated) {
            throw new CrmApiError('CRM_CONFLICT', 'Não foi possível confirmar o envio do arquivo.');
        }

        return activated;
    }

    async function authorizeDownload(
        actor: TActor,
        rawInput: unknown,
        options?: FileOperationOptions<TActor>,
    ): Promise<PresignedDownloadGrant> {
        const parsed = authorizeFileDownloadInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }

        await assertAuthorized(actor, 'download', options);

        const file = await deps.store.findFileById(actor, parsed.data.file_id);
        if (
            !file
            || file.organization_id !== actor.organizationId
            || file.status === 'deleted'
            || file.deleted_at !== null
        ) {
            throw new CrmApiError('CRM_NOT_FOUND', 'Arquivo não encontrado.');
        }

        await assertAuthorized(actor, 'download', options, file);

        if (file.status !== 'active') {
            throw new CrmApiError(
                'CRM_CONFLICT',
                'Arquivo pendente de confirmação não pode gerar link de download.',
            );
        }

        if (!isObjectKeyInOrganization(file.object_key, actor.organizationId)) {
            throw new CrmApiError('CRM_FORBIDDEN', 'Chave do objeto fora do escopo da Organização.');
        }

        const grant = await deps.bucket.createPresignedDownloadUrl({
            organizationId: actor.organizationId,
            objectKey: file.object_key,
            fileName: file.file_name,
            contentType: file.content_type,
        });

        return {
            file_id: file.id,
            download_url: grant.url,
            method: grant.method,
            expires_in_seconds: grant.expiresInSeconds,
        };
    }

    async function deleteFile(
        actor: TActor,
        rawInput: unknown,
        options?: FileOperationOptions<TActor>,
    ): Promise<StoredFileRecord> {
        const parsed = deleteStoredFileInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }

        await assertAuthorized(actor, 'delete');
        const result = await deps.store.softDeleteFile(actor, parsed.data.file_id, async (file) => {
            const baseAllowed = canPerformFileAction(actor, 'delete', {
                organizationId: file.organization_id,
            });
            if (!baseAllowed) {
                return false;
            }
            if (options?.authorize) {
                return Boolean(await options.authorize(actor, 'delete', file));
            }
            return true;
        });

        if (result.outcome === 'not_found') {
            throw new CrmApiError('CRM_NOT_FOUND', 'Arquivo não encontrado.');
        }
        if (result.outcome === 'forbidden') {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        return result.file;
    }

    return {
        authorizeUpload,
        confirmUpload,
        authorizeDownload,
        deleteFile,
    };
}
