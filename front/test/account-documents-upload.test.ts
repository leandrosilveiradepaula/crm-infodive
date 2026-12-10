import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadAccountDocument } from '@/api-clients/customers';

const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const fileId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const docId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const orgId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const userId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const grant = {
    file: { id: fileId },
    upload_url: 'http://127.0.0.1:9000/synthetic/doc.pdf',
    method: 'PUT',
    required_headers: { 'content-type': 'application/pdf', 'content-length': '10' },
    expires_in_seconds: 300,
};

const confirmedRecord = {
    id: docId,
    organization_id: orgId,
    account_id: accountId,
    stored_file_id: fileId,
    category: 'fiscal',
    description: 'Cartão CNPJ',
    file_name: 'cnpj.pdf',
    content_type: 'application/pdf',
    size_bytes: 10,
    uploaded_by: userId,
    created_at: '2026-12-09T12:00:00.000Z',
    updated_at: '2026-12-09T12:00:00.000Z',
};

function ok(data: unknown) {
    return Response.json({ ok: true, data });
}

function makeFormData(file = new File(['0123456789'], 'cnpj.pdf', { type: 'application/pdf' })) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', 'fiscal');
    formData.append('description', 'Cartão CNPJ');
    return formData;
}

afterEach(() => vi.unstubAllGlobals());

describe('account document presigned upload transport (Story 5.1)', () => {
    it('requests presigned grant, uploads directly via PUT, and confirms only after upload succeeds', async () => {
        const fetcher = vi.fn()
            .mockResolvedValueOnce(ok(grant))
            .mockResolvedValueOnce(new Response(null, { status: 200 }))
            .mockResolvedValueOnce(ok(confirmedRecord));
        vi.stubGlobal('fetch', fetcher);

        const file = new File(['0123456789'], 'cnpj.pdf', { type: 'application/pdf' });
        const doc = await uploadAccountDocument(accountId, makeFormData(file));

        expect(doc).toMatchObject({
            id: docId,
            entity_type: 'account',
            entity_id: accountId,
            name: 'cnpj.pdf',
            category: 'fiscal',
        });
        expect(fetcher).toHaveBeenCalledTimes(3);
        expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
            op: 'requestAccountDocumentUpload',
            args: [{
                account_id: accountId,
                file_name: 'cnpj.pdf',
                content_type: 'application/pdf',
                size_bytes: 10,
                category: 'fiscal',
                description: 'Cartão CNPJ',
            }],
        });
        expect(fetcher.mock.calls[1]).toEqual([
            grant.upload_url,
            { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file },
        ]);
        expect(JSON.parse(fetcher.mock.calls[2][1].body)).toEqual({
            op: 'confirmAccountDocumentUpload',
            args: [{
                account_id: accountId,
                file_id: fileId,
                category: 'fiscal',
                description: 'Cartão CNPJ',
            }],
        });
    });

    it('aborts before confirmation when bucket PUT fails', async () => {
        const fetcher = vi.fn()
            .mockResolvedValueOnce(ok(grant))
            .mockResolvedValueOnce(new Response(null, { status: 500 }));
        vi.stubGlobal('fetch', fetcher);

        await expect(uploadAccountDocument(accountId, makeFormData()))
            .rejects.toMatchObject({ code: 'CRM_INTERNAL' });
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('propagates CRM_FORBIDDEN before contacting the bucket', async () => {
        const fetcher = vi.fn().mockResolvedValueOnce(
            Response.json({ ok: false, error: { code: 'CRM_FORBIDDEN', message: 'Sem permissão.' } }, { status: 403 }),
        );
        vi.stubGlobal('fetch', fetcher);

        await expect(uploadAccountDocument(accountId, makeFormData()))
            .rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(fetcher).toHaveBeenCalledOnce();
    });
});
