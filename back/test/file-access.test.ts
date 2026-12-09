import { describe, expect, it } from 'vitest';
import {
    buildStoredFileObjectKey,
    canPerformFileAction,
    isObjectKeyInOrganization,
    normalizeContentType,
    sanitizeStoredFileName,
    verifyUploadedObjectMetadata,
    type FileActorContext,
} from '../src/domain/file-access';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const USER_ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_SELLER_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USER_SELLER_2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ENTITY_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const FILE_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('domain/file-access (AD-11, Story 3.7)', () => {
    it('builds object keys prefixed with the session organization_id and sanitizes file names', () => {
        const key = buildStoredFileObjectKey({
            organizationId: ORG_A,
            entityType: 'deal',
            entityId: ENTITY_ID,
            fileId: FILE_ID,
            fileName: '../../../Proposta Final (v2).pdf',
        });

        expect(key).toBe(`${ORG_A}/deal/${ENTITY_ID}/${FILE_ID}-Proposta_Final__v2_.pdf`);
        expect(key.startsWith(`${ORG_A}/`)).toBe(true);
        expect(isObjectKeyInOrganization(key, ORG_A)).toBe(true);
        expect(isObjectKeyInOrganization(key, ORG_B)).toBe(false);
    });

    it('rejects path traversal, wrong org prefix, and invalid segment counts', () => {
        expect(isObjectKeyInOrganization(`${ORG_A}/deal/../${FILE_ID}-a.pdf`, ORG_A)).toBe(false);
        expect(isObjectKeyInOrganization(`${ORG_A}\\deal\\${ENTITY_ID}\\a.pdf`, ORG_A)).toBe(false);
        expect(isObjectKeyInOrganization(`${ORG_B}/deal/${ENTITY_ID}/${FILE_ID}-a.pdf`, ORG_A)).toBe(false);
        expect(isObjectKeyInOrganization(`${ORG_A}/deal/${FILE_ID}-a.pdf`, ORG_A)).toBe(false);
        expect(sanitizeStoredFileName('   ...   ')).toBe('arquivo');
    });

    it('inherits parent scope and permits deletion only to admin', () => {
        const admin: FileActorContext = { userId: USER_ADMIN, organizationId: ORG_A, role: 'admin' };
        const seller: FileActorContext = { userId: USER_SELLER_1, organizationId: ORG_A, role: 'vendedor' };
        const operations: FileActorContext = { userId: USER_SELLER_2, organizationId: ORG_A, role: 'operacoes' };
        const target = { organizationId: ORG_A, entityType: 'deal' as const, parent: { organizationId: ORG_A, ownerId: seller.userId, opportunityStatus: 'won' } };
        expect(canPerformFileAction(seller, 'upload', target)).toBe(true);
        expect(canPerformFileAction(seller, 'download', { ...target, parent: { ...target.parent, ownerId: USER_SELLER_2 } })).toBe(false);
        expect(canPerformFileAction(seller, 'download', { organizationId: ORG_A, entityType: 'deal' })).toBe(false);
        expect(canPerformFileAction(operations, 'download', target)).toBe(true);
        expect(canPerformFileAction(operations, 'upload', target)).toBe(false);
        expect(canPerformFileAction(operations, 'download', { ...target, parent: { ...target.parent, opportunityStatus: 'open' } })).toBe(false);
        expect(canPerformFileAction(seller, 'delete', target)).toBe(false);
        expect(canPerformFileAction(admin, 'delete', target)).toBe(true);
        expect(canPerformFileAction(admin, 'download', { ...target, organizationId: ORG_B })).toBe(false);
    });

    it('validates uploaded object HEAD metadata against declared content-type and size', () => {
        expect(normalizeContentType('Application/PDF; charset=utf-8')).toBe('application/pdf');

        expect(
            verifyUploadedObjectMetadata(
                { contentType: 'application/pdf', sizeBytes: 1024 },
                { contentType: 'application/pdf; charset=binary', sizeBytes: 1024 },
            ),
        ).toEqual({ ok: true });

        expect(
            verifyUploadedObjectMetadata(
                { contentType: 'application/pdf', sizeBytes: 1024 },
                { contentType: 'application/pdf', sizeBytes: 2048 },
            ).ok,
        ).toBe(false);

        expect(
            verifyUploadedObjectMetadata(
                { contentType: 'application/pdf', sizeBytes: 1024 },
                { contentType: 'image/png', sizeBytes: 1024 },
            ).ok,
        ).toBe(false);

        expect(
            verifyUploadedObjectMetadata(
                { contentType: 'application/pdf', sizeBytes: 1024 },
                null,
            ).ok,
        ).toBe(false);
    });
});
