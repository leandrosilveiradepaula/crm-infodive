import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadOrganizationLogo } from '@/api-clients/settings';

const fileId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const grant = { file: { id: fileId }, upload_url: 'http://127.0.0.1:9000/synthetic/logo.png',
    method: 'PUT', required_headers: { 'content-type': 'image/png', 'content-length': '4' }, expires_in_seconds: 300 };
function ok(data: unknown) { return Response.json({ ok: true, data }); }

afterEach(() => vi.unstubAllGlobals());

describe('organization logo browser transport', () => {
    it('requests a scoped grant, uploads the File body and only then confirms via the settings API', async () => {
        const uploaded = { id: fileId, status: 'active' };
        const fetcher = vi.fn().mockResolvedValueOnce(ok(grant))
            .mockResolvedValueOnce(new Response(null, { status: 200 })).mockResolvedValueOnce(ok(uploaded));
        vi.stubGlobal('fetch', fetcher);
        const file = new File(['logo'], 'logo.png', { type: 'image/png' });
        expect(await uploadOrganizationLogo(file)).toEqual(uploaded);
        expect(fetcher).toHaveBeenCalledTimes(3);
        const [requestUrl, requestOptions] = fetcher.mock.calls[0];
        expect(requestUrl).toBe('/api/crm/settings');
        expect(JSON.parse(requestOptions.body)).toEqual({ op: 'requestLogoUpload', args: [{ file_name: 'logo.png', content_type: 'image/png', size_bytes: 4 }] });
        expect(fetcher.mock.calls[1]).toEqual([grant.upload_url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: file }]);
        expect(JSON.parse(fetcher.mock.calls[2][1].body)).toEqual({ op: 'confirmLogoUpload', args: [{ file_id: fileId }] });
    });

    it('does not confirm or save after a failed bucket upload', async () => {
        const fetcher = vi.fn().mockResolvedValueOnce(ok(grant)).mockResolvedValueOnce(new Response(null, { status: 500 }));
        vi.stubGlobal('fetch', fetcher);
        await expect(uploadOrganizationLogo(new File(['logo'], 'logo.png', { type: 'image/png' })))
            .rejects.toMatchObject({ code: 'CRM_INTERNAL' });
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('propagates a denied grant before contacting the bucket', async () => {
        const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ ok: false, error: { code: 'CRM_FORBIDDEN', message: 'Sem permissão.' } }, { status: 403 }));
        vi.stubGlobal('fetch', fetcher);
        await expect(uploadOrganizationLogo(new File(['logo'], 'logo.png', { type: 'image/png' })))
            .rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(fetcher).toHaveBeenCalledOnce();
    });
});
