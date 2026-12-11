import { randomBytes, randomUUID } from 'node:crypto';
import {
    CreateBucketCommand,
    DeleteBucketCommand,
    DeleteObjectsCommand,
    ListObjectsV2Command,
    S3Client,
} from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildStoredFileObjectKey } from '../../src/domain/file-access';
import { createS3StorageBucketRepository } from '../../src/repositories/storage-bucket-repository';

function resolveLocalMinioConfig() {
    const endpoint = process.env.CRM_STORAGE_MINIO_ENDPOINT?.trim();
    if (!endpoint) {
        if (process.env.CRM_STORAGE_MINIO_REQUIRED === 'true') {
            throw new Error('CRM_STORAGE_MINIO_REQUIRED: CRM_STORAGE_MINIO_ENDPOINT must be set');
        }
        return null;
    }

    let parsed: URL;
    try {
        parsed = new URL(endpoint);
    } catch {
        throw new Error('CRM_STORAGE_MINIO_UNSAFE_TARGET: invalid MinIO endpoint URL');
    }

    if (
        !['http:', 'https:'].includes(parsed.protocol)
        || !['127.0.0.1', 'localhost'].includes(parsed.hostname.toLowerCase())
    ) {
        throw new Error('CRM_STORAGE_MINIO_UNSAFE_TARGET: only local MinIO (127.0.0.1/localhost) is allowed');
    }

    const accessKeyId = process.env.CRM_STORAGE_MINIO_ACCESS_KEY?.trim();
    const secretAccessKey = process.env.CRM_STORAGE_MINIO_SECRET_KEY?.trim();
    if (!accessKeyId || !secretAccessKey) {
        throw new Error('CRM_STORAGE_MINIO_REQUIRED: MinIO test credentials must be set');
    }

    return {
        endpoint,
        accessKeyId,
        secretAccessKey,
        region: process.env.CRM_STORAGE_MINIO_REGION?.trim() || 'us-east-1',
    };
}

const minioConfig = resolveLocalMinioConfig();

describe.skipIf(!minioConfig)('S3 bucket repository integration against local MinIO (Story 3.7)', () => {
    const bucketName = `crm-it-${randomBytes(6).toString('hex')}`;
    let adminClient: S3Client;
    let repository: ReturnType<typeof createS3StorageBucketRepository>;

    beforeAll(async () => {
        if (!minioConfig) throw new Error('CRM_STORAGE_MINIO_REQUIRED: missing config');
        adminClient = new S3Client({
            endpoint: minioConfig.endpoint,
            region: minioConfig.region,
            forcePathStyle: true,
            credentials: {
                accessKeyId: minioConfig.accessKeyId,
                secretAccessKey: minioConfig.secretAccessKey,
            },
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
        });

        await adminClient.send(new CreateBucketCommand({ Bucket: bucketName }));

        repository = createS3StorageBucketRepository({
            env: {
                S3_ENDPOINT: minioConfig.endpoint,
                S3_BUCKET: bucketName,
                S3_ACCESS_KEY_ID: minioConfig.accessKeyId,
                S3_SECRET_ACCESS_KEY: minioConfig.secretAccessKey,
                S3_REGION: minioConfig.region,
                S3_FORCE_PATH_STYLE: 'true',
            },
        });
    }, 30_000);

    afterAll(async () => {
        try {
            if (adminClient) {
                const listed = await adminClient.send(new ListObjectsV2Command({ Bucket: bucketName }));
                const objects = (listed.Contents ?? [])
                    .map((item) => item.Key)
                    .filter((key): key is string => typeof key === 'string')
                    .map((Key) => ({ Key }));
                if (objects.length > 0) {
                    await adminClient.send(
                        new DeleteObjectsCommand({ Bucket: bucketName, Delete: { Objects: objects } }),
                    );
                }
                await adminClient.send(new DeleteBucketCommand({ Bucket: bucketName }));
            }
        } finally {
            repository?.close();
            adminClient?.destroy();
        }
    }, 30_000);

    it('uploads via 5-minute presigned PUT, verifies HEAD metadata, and downloads via presigned GET', async () => {
        const orgId = randomUUID();
        const entityId = randomUUID();
        const fileId = randomUUID();
        const payload = Buffer.from('%PDF-1.4\nSynthetic CRM Infodive test document\n', 'utf-8');
        const objectKey = buildStoredFileObjectKey({
            organizationId: orgId,
            entityType: 'deal',
            entityId,
            fileId,
            fileName: 'proposta-sintetica.pdf',
        });

        expect(await repository.headObject({ organizationId: orgId, objectKey })).toBeNull();

        const uploadGrant = await repository.createPresignedUploadUrl({
            organizationId: orgId,
            objectKey,
            contentType: 'application/pdf',
            sizeBytes: payload.byteLength,
        });

        const putResponse = await fetch(uploadGrant.url, {
            method: uploadGrant.method,
            headers: uploadGrant.requiredHeaders,
            body: payload,
        });
        expect(putResponse.status).toBe(200);

        const head = await repository.headObject({ organizationId: orgId, objectKey });
        expect(head).toEqual({
            contentType: 'application/pdf',
            sizeBytes: payload.byteLength,
        });

        const downloadGrant = await repository.createPresignedDownloadUrl({
            organizationId: orgId,
            objectKey,
            fileName: 'proposta-sintetica.pdf',
            contentType: 'application/pdf',
        });
        const getResponse = await fetch(downloadGrant.url, { method: downloadGrant.method });
        expect(getResponse.status).toBe(200);
        expect(getResponse.headers.get('content-disposition')).toBe(
            'attachment; filename="proposta-sintetica.pdf"',
        );
        const downloaded = Buffer.from(await getResponse.arrayBuffer());
        expect(downloaded.equals(payload)).toBe(true);
        expect((await repository.getObject({ organizationId: orgId, objectKey }))?.equals(payload)).toBe(true);
        expect(await repository.getObject({ organizationId: orgId, objectKey: `${objectKey}.missing` })).toBeNull();
    });

    it('stores a server-generated document only under the organization prefix', async () => {
        const orgId = randomUUID();
        const bytes = Buffer.from('%PDF-1.4\nSynthetic acceptance term\n', 'utf-8');
        const objectKey = buildStoredFileObjectKey({
            organizationId: orgId, entityType: 'sales_order', entityId: randomUUID(), fileId: randomUUID(), fileName: 'termo.pdf',
        });

        await repository.putObject({ organizationId: orgId, objectKey, contentType: 'application/pdf', bytes });

        expect(await repository.headObject({ organizationId: orgId, objectKey }))
            .toEqual({ contentType: 'application/pdf', sizeBytes: bytes.length });
        await expect(repository.putObject({ organizationId: randomUUID(), objectKey, contentType: 'application/pdf', bytes }))
            .rejects.toThrow();
    });

    it('rejects PUT uploads when Content-Length or Content-Type diverges from the signed grant', async () => {
        const orgId = randomUUID();
        const entityId = randomUUID();
        const fileId = randomUUID();
        const objectKey = buildStoredFileObjectKey({
            organizationId: orgId,
            entityType: 'account',
            entityId,
            fileId,
            fileName: 'documento.pdf',
        });

        const authorizedPayload = Buffer.from('0123456789', 'utf-8'); // 10 bytes
        const uploadGrant = await repository.createPresignedUploadUrl({
            organizationId: orgId,
            objectKey,
            contentType: 'application/pdf',
            sizeBytes: authorizedPayload.byteLength,
        });

        // Wrong Content-Type
        const wrongTypeRes = await fetch(uploadGrant.url, {
            method: 'PUT',
            headers: {
                'content-type': 'image/png',
                'content-length': String(authorizedPayload.byteLength),
            },
            body: authorizedPayload,
        });
        expect(wrongTypeRes.ok).toBe(false);
        expect(wrongTypeRes.status).toBe(403);

        // Wrong Content-Length (larger body than authorized)
        const wrongSizePayload = Buffer.from('0123456789-extra-bytes', 'utf-8');
        const wrongSizeRes = await fetch(uploadGrant.url, {
            method: 'PUT',
            headers: {
                'content-type': 'application/pdf',
                'content-length': String(wrongSizePayload.byteLength),
            },
            body: wrongSizePayload,
        });
        expect(wrongSizeRes.ok).toBe(false);
        expect(wrongSizeRes.status).toBe(403);

        // Object must not exist in MinIO after both rejected uploads
        expect(await repository.headObject({ organizationId: orgId, objectKey })).toBeNull();
    });
});
