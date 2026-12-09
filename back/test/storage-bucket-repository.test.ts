import { describe, expect, it } from 'vitest';
import { CrmApiError } from '../src/contracts/api-rpc';
import { STORED_FILE_PRESIGNED_TTL_SECONDS } from '../src/contracts/stored-file';
import { buildStoredFileObjectKey } from '../src/domain/file-access';
import { createS3StorageBucketRepository } from '../src/repositories/storage-bucket-repository';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const ENTITY_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const FILE_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('storage-bucket-repository presign behavior (AD-11, Story 3.7)', () => {
    it('generates 5-minute presigned PUT/GET URLs for MinIO local (path-style) signing content-type and content-length', async () => {
        const repo = createS3StorageBucketRepository({
            env: {
                S3_ENDPOINT: 'http://127.0.0.1:9000',
                S3_BUCKET: 'crm-infodive-local',
                S3_ACCESS_KEY_ID: 'synthetic-minio-user',
                S3_SECRET_ACCESS_KEY: 'synthetic-minio-secret',
                S3_REGION: 'us-east-1',
                S3_FORCE_PATH_STYLE: 'true',
            },
        });
        try {
            const objectKey = buildStoredFileObjectKey({
                organizationId: ORG_A,
                entityType: 'account',
                entityId: ENTITY_ID,
                fileId: FILE_ID,
                fileName: 'contrato.pdf',
            });

            const upload = await repo.createPresignedUploadUrl({
                organizationId: ORG_A,
                objectKey,
                contentType: 'application/pdf',
                sizeBytes: 4096,
            });

            expect(upload.method).toBe('PUT');
            expect(upload.expiresInSeconds).toBe(STORED_FILE_PRESIGNED_TTL_SECONDS);
            expect(upload.requiredHeaders).toEqual({
                'content-type': 'application/pdf',
                'content-length': '4096',
            });

            const uploadUrl = new URL(upload.url);
            expect(uploadUrl.origin).toBe('http://127.0.0.1:9000');
            expect(uploadUrl.pathname).toBe(`/crm-infodive-local/${objectKey}`);
            expect(uploadUrl.searchParams.get('X-Amz-Expires')).toBe('300');
            const signedHeaders = (uploadUrl.searchParams.get('X-Amz-SignedHeaders') ?? '').split(';');
            expect(signedHeaders).toContain('content-type');
            expect(signedHeaders).toContain('content-length');
            expect(signedHeaders).toContain('host');

            const download = await repo.createPresignedDownloadUrl({
                organizationId: ORG_A,
                objectKey,
                fileName: 'contrato.pdf',
                contentType: 'application/pdf',
            });
            const downloadUrl = new URL(download.url);
            expect(download.method).toBe('GET');
            expect(download.expiresInSeconds).toBe(300);
            expect(downloadUrl.pathname).toBe(`/crm-infodive-local/${objectKey}`);
            expect(downloadUrl.searchParams.get('X-Amz-Expires')).toBe('300');
            expect(downloadUrl.searchParams.get('response-content-disposition')).toBe(
                'attachment; filename="contrato.pdf"',
            );
        } finally {
            repo.close();
        }
    });

    it('switches to Railway Bucket endpoint/style using only env variables', async () => {
        const repo = createS3StorageBucketRepository({
            env: {
                S3_ENDPOINT: 'https://storage.railway.app',
                S3_BUCKET: 'crm-infodive-prod',
                S3_ACCESS_KEY_ID: 'synthetic-railway-key',
                S3_SECRET_ACCESS_KEY: 'synthetic-railway-secret',
                S3_REGION: 'auto',
            },
        });
        try {
            const objectKey = buildStoredFileObjectKey({
                organizationId: ORG_A,
                entityType: 'proposal',
                entityId: ENTITY_ID,
                fileId: FILE_ID,
                fileName: 'proposta.pdf',
            });

            const upload = await repo.createPresignedUploadUrl({
                organizationId: ORG_A,
                objectKey,
                contentType: 'application/pdf',
                sizeBytes: 512,
            });

            const uploadUrl = new URL(upload.url);
            expect(uploadUrl.protocol).toBe('https:');
            expect(uploadUrl.hostname).toBe('crm-infodive-prod.storage.railway.app');
            expect(uploadUrl.pathname).toBe(`/${objectKey}`);
            expect(uploadUrl.searchParams.get('X-Amz-Expires')).toBe('300');
        } finally {
            repo.close();
        }
    });

    it('refuses to sign URLs or HEAD objects when the key does not belong to the actor organization', async () => {
        const repo = createS3StorageBucketRepository({
            env: {
                S3_ENDPOINT: 'http://127.0.0.1:9000',
                S3_BUCKET: 'crm-infodive-local',
                S3_ACCESS_KEY_ID: 'synthetic-minio-user',
                S3_SECRET_ACCESS_KEY: 'synthetic-minio-secret',
                S3_REGION: 'us-east-1',
                S3_FORCE_PATH_STYLE: 'true',
            },
        });
        try {
            const foreignKey = `${ORG_B}/deal/${ENTITY_ID}/${FILE_ID}-sigilo.pdf`;

            await expect(
                repo.createPresignedUploadUrl({
                    organizationId: ORG_A,
                    objectKey: foreignKey,
                    contentType: 'application/pdf',
                    sizeBytes: 100,
                }),
            ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_FORBIDDEN' });

            await expect(
                repo.createPresignedDownloadUrl({
                    organizationId: ORG_A,
                    objectKey: foreignKey,
                    fileName: 'sigilo.pdf',
                    contentType: 'application/pdf',
                }),
            ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_FORBIDDEN' });

            await expect(
                repo.headObject({ organizationId: ORG_A, objectKey: foreignKey }),
            ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_FORBIDDEN' });
        } finally {
            repo.close();
        }
    });
});
