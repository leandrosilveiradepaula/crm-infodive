import { describe, expect, it, vi } from 'vitest';
import { CrmApiError } from '../src/contracts/api-rpc';
import { createDomainRpcHandler } from '../src/api/rpc-handler';
import type { StoredFileRecord } from '../src/contracts/stored-file';
import type { FileActorContext } from '../src/domain/file-access';
import type {
    BucketObjectHead,
    StorageBucketPort,
} from '../src/repositories/storage-bucket-repository';
import {
    createFileStorageService,
    type StoredFilesStorePort,
} from '../src/services/FileStorageService';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const ADMIN_A: FileActorContext = {
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    organizationId: ORG_A,
    role: 'admin',
};
const SELLER_A1: FileActorContext = {
    userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    organizationId: ORG_A,
    role: 'vendedor',
};
const SELLER_A2: FileActorContext = {
    userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    organizationId: ORG_A,
    role: 'vendedor',
};
const ADMIN_B: FileActorContext = {
    userId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    organizationId: ORG_B,
    role: 'admin',
};
const ENTITY_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function createInMemoryDeps() {
    const records = new Map<string, StoredFileRecord>();
    const objects = new Map<string, BucketObjectHead>();

    const bucket: StorageBucketPort = {
        createPresignedUploadUrl: vi.fn(async (params) => ({
            url: `http://127.0.0.1:9000/test-bucket/${params.objectKey}?X-Amz-Expires=300`,
            method: 'PUT' as const,
            expiresInSeconds: 300 as const,
            requiredHeaders: {
                'content-type': params.contentType,
                'content-length': String(params.sizeBytes),
            },
        })),
        createPresignedDownloadUrl: vi.fn(async (params) => ({
            url: `http://127.0.0.1:9000/test-bucket/${params.objectKey}?X-Amz-Expires=300&download=1`,
            method: 'GET' as const,
            expiresInSeconds: 300 as const,
        })),
        headObject: vi.fn(async ({ objectKey }) => objects.get(objectKey) ?? null),
    };

    const store: StoredFilesStorePort<FileActorContext> = {
        async createPendingFile(actor, input) {
            const now = new Date().toISOString();
            const record: StoredFileRecord = {
                id: input.id,
                organization_id: actor.organizationId,
                uploaded_by: actor.userId,
                entity_type: input.entityType,
                entity_id: input.entityId,
                category: input.category,
                file_name: input.fileName,
                object_key: input.objectKey,
                content_type: input.contentType,
                size_bytes: input.sizeBytes,
                status: 'pending',
                deleted_at: null,
                deleted_by: null,
                created_at: now,
                updated_at: now,
            };
            records.set(record.id, record);
            return record;
        },
        async findFileById(actor, fileId) {
            const row = records.get(fileId);
            // Mirrors RLS tenant isolation
            if (!row || row.organization_id !== actor.organizationId) {
                return null;
            }
            return row;
        },
        async activatePendingFile(actor, fileId) {
            const row = records.get(fileId);
            if (!row || row.organization_id !== actor.organizationId || row.status !== 'pending') {
                return null;
            }
            const updated: StoredFileRecord = {
                ...row,
                status: 'active',
                updated_at: new Date().toISOString(),
            };
            records.set(fileId, updated);
            return updated;
        },
        async softDeleteFile(actor, fileId, canDelete) {
            const row = records.get(fileId);
            if (!row || row.organization_id !== actor.organizationId || row.status === 'deleted') {
                return { outcome: 'not_found' };
            }
            if (!(await canDelete(row))) {
                return { outcome: 'forbidden' };
            }
            const now = new Date().toISOString();
            const updated: StoredFileRecord = {
                ...row,
                status: 'deleted',
                deleted_at: now,
                deleted_by: actor.userId,
                updated_at: now,
            };
            records.set(fileId, updated);
            return { outcome: 'deleted', file: updated };
        },
    };

    const resolveParent = vi.fn(async () => ({ organizationId: ORG_A, ownerId: SELLER_A1.userId, opportunityStatus: 'won' }));
    const service = createFileStorageService({ bucket, store, resolveParent });
    return { service, bucket, store, records, objects, resolveParent };
}

describe('FileStorageService lifecycle and authorization (AD-11, Story 3.7)', () => {
    it('denies seller access to another owner and operations writes before any bucket effect', async () => {
        const { service, bucket, store, objects, records, resolveParent } = createInMemoryDeps();
        const operations = { ...SELLER_A2, role: 'operacoes' as const };
        const input = { entity_type: 'proposal', entity_id: ENTITY_ID, file_name: 'synthetic.pdf', content_type: 'application/pdf', size_bytes: 10 };
        await expect(service.authorizeUpload(SELLER_A2, input)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service.authorizeUpload(operations, input)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(records.size).toBe(0);
        expect(bucket.createPresignedUploadUrl).not.toHaveBeenCalled();

        const grant = await service.authorizeUpload(SELLER_A1, input);
        await expect(service.confirmUpload(SELLER_A2, { file_id: grant.file.id })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service.confirmUpload(operations, { file_id: grant.file.id })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(bucket.headObject).not.toHaveBeenCalled();
        objects.set(grant.file.object_key, { contentType: 'application/pdf', sizeBytes: 10 });
        await service.confirmUpload(SELLER_A1, { file_id: grant.file.id });
        await expect(service.authorizeDownload(SELLER_A2, { file_id: grant.file.id })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        resolveParent.mockResolvedValue({ organizationId: ORG_A, ownerId: SELLER_A1.userId, opportunityStatus: 'open' });
        await expect(service.authorizeDownload(operations, { file_id: grant.file.id })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(bucket.createPresignedDownloadUrl).not.toHaveBeenCalled();
        await expect(service.deleteFile(SELLER_A1, { file_id: grant.file.id })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(records.get(grant.file.id)?.status).toBe('active');

        const unresolved = createFileStorageService({ bucket, store });
        await expect(unresolved.authorizeUpload(SELLER_A1, input)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(unresolved.authorizeDownload(SELLER_A1, { file_id: grant.file.id })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
    });

    it('serializes denied file operations in the CRM_FORBIDDEN envelope', async () => {
        const { service } = createInMemoryDeps();
        const handler = createDomainRpcHandler('proposals', {
            denied: () => service.deleteFile(SELLER_A1, { file_id: ENTITY_ID }),
        });
        vi.stubEnv('SITE_URL', 'http://localhost');
        try {
            const response = await handler(new Request('http://localhost/api/crm/proposals', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
                body: JSON.stringify({ op: 'denied', args: [] }),
            }));
            expect(response.status).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it('creates pending record prefixed with session organization_id, blocks download while pending, activates only after matching HEAD, and blocks download after logical delete', async () => {
        const { service, bucket, objects } = createInMemoryDeps();

        const grant = await service.authorizeUpload(SELLER_A1, {
            entity_type: 'deal',
            entity_id: ENTITY_ID,
            category: 'contrato',
            file_name: 'evidencia.pdf',
            content_type: 'application/pdf',
            size_bytes: 2048,
        });

        expect(grant.file.status).toBe('pending');
        expect(grant.file.organization_id).toBe(ORG_A);
        expect(grant.file.object_key.startsWith(`${ORG_A}/deal/${ENTITY_ID}/`)).toBe(true);
        expect(grant.expires_in_seconds).toBe(300);
        expect(grant.required_headers).toEqual({
            'content-type': 'application/pdf',
            'content-length': '2048',
        });

        // 1. Pending file cannot generate download URL
        await expect(
            service.authorizeDownload(SELLER_A1, { file_id: grant.file.id }),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_CONFLICT' });
        expect(bucket.createPresignedDownloadUrl).not.toHaveBeenCalled();

        // 2. Divergent size on HEAD is rejected and record stays pending
        objects.set(grant.file.object_key, { contentType: 'application/pdf', sizeBytes: 9999 });
        await expect(
            service.confirmUpload(SELLER_A1, { file_id: grant.file.id }),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_VALIDATION' });

        await expect(
            service.authorizeDownload(SELLER_A1, { file_id: grant.file.id }),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_CONFLICT' });
        expect(bucket.createPresignedDownloadUrl).not.toHaveBeenCalled();

        // 3. Matching HEAD activates the file and unlocks 5-minute download URL
        objects.set(grant.file.object_key, { contentType: 'application/pdf', sizeBytes: 2048 });
        const active = await service.confirmUpload(SELLER_A1, { file_id: grant.file.id });
        expect(active.status).toBe('active');

        const download = await service.authorizeDownload(SELLER_A1, { file_id: grant.file.id });
        expect(download.expires_in_seconds).toBe(300);
        expect(download.method).toBe('GET');
        expect(bucket.createPresignedDownloadUrl).toHaveBeenCalledTimes(1);

        // 4. Cross-organization actor cannot download
        await expect(
            service.authorizeDownload(ADMIN_B, { file_id: grant.file.id }),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_NOT_FOUND' });
        expect(bucket.createPresignedDownloadUrl).toHaveBeenCalledTimes(1);

        // 5. Non-author non-admin cannot delete
        await expect(
            service.deleteFile(SELLER_A2, { file_id: grant.file.id }),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_FORBIDDEN' });

        // 6. Admin performs logical delete and deleted file stops generating URL
        const deleted = await service.deleteFile(ADMIN_A, { file_id: grant.file.id });
        expect(deleted.status).toBe('deleted');
        expect(deleted.deleted_at).not.toBeNull();
        expect(deleted.deleted_by).toBe(ADMIN_A.userId);

        await expect(
            service.authorizeDownload(ADMIN_A, { file_id: grant.file.id }),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_NOT_FOUND' });
        expect(bucket.createPresignedDownloadUrl).toHaveBeenCalledTimes(1);
    });

    it('rejects client-supplied organization_id/object_key fields and denied authorization without issuing any URL', async () => {
        const { service, bucket } = createInMemoryDeps();

        await expect(
            service.authorizeUpload(SELLER_A1, {
                entity_type: 'account',
                entity_id: ENTITY_ID,
                file_name: 'cnpj.pdf',
                content_type: 'application/pdf',
                size_bytes: 500,
                organization_id: ORG_B,
            }),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_VALIDATION' });

        await expect(
            service.authorizeUpload(
                SELLER_A1,
                {
                    entity_type: 'account',
                    entity_id: ENTITY_ID,
                    file_name: 'cnpj.pdf',
                    content_type: 'application/pdf',
                    size_bytes: 500,
                },
                { authorize: () => false },
            ),
        ).rejects.toMatchObject({ name: CrmApiError.name, code: 'CRM_FORBIDDEN' });

        expect(bucket.createPresignedUploadUrl).not.toHaveBeenCalled();
    });
});
