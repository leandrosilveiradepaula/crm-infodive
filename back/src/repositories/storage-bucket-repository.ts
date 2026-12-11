import {
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { CrmApiError } from '../contracts/api-rpc';
import {
    STORED_FILE_PRESIGNED_TTL_SECONDS,
    type StoredFileAllowedMimeType,
} from '../contracts/stored-file';
import { isObjectKeyInOrganization, sanitizeStoredFileName } from '../domain/file-access';
import { parseStorageEnv, type StorageEnv } from '../lib/env';

export interface PresignedUploadRequest {
    readonly organizationId: string;
    readonly objectKey: string;
    readonly contentType: StoredFileAllowedMimeType;
    readonly sizeBytes: number;
}

export interface PresignedUploadResult {
    readonly url: string;
    readonly method: 'PUT';
    readonly expiresInSeconds: typeof STORED_FILE_PRESIGNED_TTL_SECONDS;
    readonly requiredHeaders: {
        readonly 'content-type': StoredFileAllowedMimeType;
        readonly 'content-length': string;
    };
}

export interface PresignedDownloadRequest {
    readonly organizationId: string;
    readonly objectKey: string;
    readonly fileName: string;
    readonly contentType: StoredFileAllowedMimeType;
}

export interface PresignedDownloadResult {
    readonly url: string;
    readonly method: 'GET';
    readonly expiresInSeconds: typeof STORED_FILE_PRESIGNED_TTL_SECONDS;
}

export interface BucketObjectHead {
    readonly contentType: string | null;
    readonly sizeBytes: number | null;
}

/** Server-side read, for files the back has to open itself (invoices). */
export interface StorageObjectReader {
    getObject(params: { organizationId: string; objectKey: string }): Promise<Buffer | null>;
}

export interface StorageObjectWriter {
    putObject(params: Omit<PresignedUploadRequest, 'sizeBytes'> & { bytes: Buffer }): Promise<void>;
}

export interface StorageBucketPort {
    createPresignedUploadUrl(params: PresignedUploadRequest): Promise<PresignedUploadResult>;
    createPresignedDownloadUrl(params: PresignedDownloadRequest): Promise<PresignedDownloadResult>;
    headObject(params: { organizationId: string; objectKey: string }): Promise<BucketObjectHead | null>;
    close?(): void;
}

function assertSafeScopedKey(objectKey: string, organizationId: string): void {
    if (!isObjectKeyInOrganization(objectKey, organizationId)) {
        throw new CrmApiError('CRM_FORBIDDEN', 'Chave do objeto fora do escopo da Organização.');
    }
}

function isS3NotFoundError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
        return false;
    }
    const candidate = error as {
        name?: unknown;
        Code?: unknown;
        $metadata?: { httpStatusCode?: unknown };
    };
    if (candidate.$metadata?.httpStatusCode === 404) {
        return true;
    }
    return candidate.name === 'NotFound' || candidate.name === 'NoSuchKey' || candidate.Code === 'NoSuchKey';
}

function formatAttachmentDisposition(fileName: string): string {
    const safeName = sanitizeStoredFileName(fileName);
    return `attachment; filename="${safeName}"`;
}

/**
 * Único ponto de acesso ao SDK S3 no servidor (AD-11).
 * Funciona com MinIO local e com Railway Bucket variando apenas as variáveis S3_*.
 */
export function createS3StorageBucketRepository(options?: {
    env?: StorageEnv | Record<string, string | undefined>;
}): StorageBucketPort & StorageObjectReader & StorageObjectWriter & { readonly bucket: string; close(): void } {
    const config: StorageEnv =
        options?.env && 'S3_FORCE_PATH_STYLE' in options.env && typeof options.env.S3_FORCE_PATH_STYLE === 'boolean'
            ? (options.env as StorageEnv)
            : parseStorageEnv(options?.env as Record<string, string | undefined> | undefined);

    const client = new S3Client({
        endpoint: config.S3_ENDPOINT,
        region: config.S3_REGION,
        forcePathStyle: config.S3_FORCE_PATH_STYLE,
        credentials: {
            accessKeyId: config.S3_ACCESS_KEY_ID,
            secretAccessKey: config.S3_SECRET_ACCESS_KEY,
        },
        // Evita headers de checksum CRC32 automáticos em URLs pré-assinadas PUT,
        // garantindo compatibilidade com MinIO e Railway Bucket via HTTP PUT padrão.
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
    });

    async function createPresignedUploadUrl(params: PresignedUploadRequest): Promise<PresignedUploadResult> {
        assertSafeScopedKey(params.objectKey, params.organizationId);

        const command = new PutObjectCommand({
            Bucket: config.S3_BUCKET,
            Key: params.objectKey,
            ContentType: params.contentType,
            ContentLength: params.sizeBytes,
        });

        // Assina explicitamente Content-Type e Content-Length para que o bucket recuse
        // uploads com tipo ou tamanho diferente do autorizado.
        const url = await getSignedUrl(client, command, {
            expiresIn: STORED_FILE_PRESIGNED_TTL_SECONDS,
            signableHeaders: new Set(['content-type', 'content-length']),
        });

        return {
            url,
            method: 'PUT',
            expiresInSeconds: STORED_FILE_PRESIGNED_TTL_SECONDS,
            requiredHeaders: {
                'content-type': params.contentType,
                'content-length': String(params.sizeBytes),
            },
        };
    }

    async function createPresignedDownloadUrl(params: PresignedDownloadRequest): Promise<PresignedDownloadResult> {
        assertSafeScopedKey(params.objectKey, params.organizationId);

        const command = new GetObjectCommand({
            Bucket: config.S3_BUCKET,
            Key: params.objectKey,
            ResponseContentDisposition: formatAttachmentDisposition(params.fileName),
            ResponseContentType: params.contentType,
        });

        const url = await getSignedUrl(client, command, {
            expiresIn: STORED_FILE_PRESIGNED_TTL_SECONDS,
        });

        return {
            url,
            method: 'GET',
            expiresInSeconds: STORED_FILE_PRESIGNED_TTL_SECONDS,
        };
    }

    async function headObject(params: {
        organizationId: string;
        objectKey: string;
    }): Promise<BucketObjectHead | null> {
        assertSafeScopedKey(params.objectKey, params.organizationId);

        try {
            const response = await client.send(
                new HeadObjectCommand({
                    Bucket: config.S3_BUCKET,
                    Key: params.objectKey,
                }),
            );
            return {
                contentType: response.ContentType ?? null,
                sizeBytes: typeof response.ContentLength === 'number' ? response.ContentLength : null,
            };
        } catch (error) {
            if (isS3NotFoundError(error)) {
                return null;
            }
            throw error;
        }
    }

    async function getObject(params: { organizationId: string; objectKey: string }): Promise<Buffer | null> {
        assertSafeScopedKey(params.objectKey, params.organizationId);

        try {
            const response = await client.send(new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: params.objectKey }));
            return response.Body ? Buffer.from(await response.Body.transformToByteArray()) : null;
        } catch (error) {
            if (isS3NotFoundError(error)) {
                return null;
            }
            throw error;
        }
    }

    async function putObject(params: Parameters<StorageObjectWriter['putObject']>[0]): Promise<void> {
        assertSafeScopedKey(params.objectKey, params.organizationId);
        await client.send(new PutObjectCommand({
            Bucket: config.S3_BUCKET, Key: params.objectKey, Body: params.bytes,
            ContentType: params.contentType, ContentLength: params.bytes.length,
        }));
    }

    return {
        bucket: config.S3_BUCKET,
        getObject,
        putObject,
        createPresignedUploadUrl,
        createPresignedDownloadUrl,
        headObject,
        close: () => client.destroy(),
    };
}
