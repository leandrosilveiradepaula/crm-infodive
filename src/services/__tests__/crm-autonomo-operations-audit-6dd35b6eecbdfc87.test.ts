import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../app/api/contracts/[id]/pdf/route';

const mocks = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn(), render: vi.fn(), fetch: vi.fn() }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('@react-pdf/renderer', () => ({ renderToBuffer: mocks.render }));
vi.mock('@/components/contracts/ContractPdfDocument', () => ({ ContractPdfDocument: () => null }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const row = {
    id, organization_id: org, title: 'Draft', company_name: 'Company', value: 10,
    status: 'draft', type: 'service', version_token: 'a'.repeat(64),
    content_json: { text: 'Document' }, acceptance: null,
};
const request = () => new Request('http://localhost/api/contracts/test/pdf');
const params = (value = id) => ({ params: Promise.resolve({ id: value }) });

beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ userId: actor, organizationId: org });
    mocks.render.mockResolvedValue(Buffer.from('synthetic pdf'));
    vi.stubGlobal('fetch', mocks.fetch);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('contract PDF read boundaries', () => {
    it('reports a rejected scoped read as a sanitized server failure with correlated telemetry', async () => {
        mocks.rpc.mockRejectedValueOnce(new Error('private synthetic database detail'));
        const response = await GET(request(), params());
        const body = await response.text();
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(502);
        expect(JSON.parse(body)).toEqual({ error: 'Não foi possível carregar o contrato.' });
        expect(requestId).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`"requestId":"${requestId}"`));
        const events = vi.mocked(console.error).mock.calls.map(([line]) => String(line));
        // Assert the actual emitted event, not an escaped JSON serialization of the spy arguments.
        expect(events).toContainEqual(expect.stringContaining('"status":502'));
        const matching = events.map(line => { try { return JSON.parse(line); } catch { return null; } })
            .find(event => event?.requestId === requestId);
        expect(matching).toMatchObject({ event: 'crm.api', version: 1, operation: 'contract.pdf.read', requestId, status: 502, outcome: 'response' });
        expect(body + JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('private synthetic database detail');
        expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('crm_read_contracts', { p_org: org, p_actor: actor, p_id: id });
        expect(mocks.render).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it.each([
        { ...row, organization_id: 'foreign' },
        { ...row, acceptance: { actor_name: 'Name' } },
    ])('reports an invalid scoped projection as a server failure', async contract => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, contract }, error: null });
        const response = await GET(request(), params());
        expect(response.status).toBe(502);
        expect(await response.json()).toEqual({ error: 'Não foi possível carregar o contrato.' });
        expect(mocks.render).not.toHaveBeenCalled();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"status":502'));
    });

    it.each([
        { data: null, error: { code: '08006', message: 'private synthetic transport detail' } },
        { data: null, error: { code: '42501', message: 'unexpected permission failure' } },
        { data: null, error: null },
        { data: { success: false }, error: null },
        { data: { success: true, contract: { ...row, id: org } }, error: null },
    ])('does not disguise an unconfirmed database response as 404 (%#)', async receipt => {
        mocks.rpc.mockResolvedValueOnce(receipt);
        const response = await GET(request(), params());
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(response.status).toBe(502);
        expect(await response.json()).toEqual({ error: 'Não foi possível carregar o contrato.' });
        expect(mocks.render).not.toHaveBeenCalled();
        const events = vi.mocked(console.error).mock.calls.map(([line]) => String(line));
        const matching = events.map(line => { try { return JSON.parse(line); } catch { return null; } })
            .find(event => event?.requestId === requestId);
        expect(requestId).toBeTruthy();
        expect(matching).toMatchObject({ operation: 'contract.pdf.read', status: 502, outcome: 'response' });
        expect(events.join(' ')).not.toContain('private synthetic transport detail');
    });

    it('preserves session and scoped denial behavior without rendering', async () => {
        mocks.session.mockRejectedValueOnce(new Error('private session detail'));
        expect((await GET(request(), params())).status).toBe(401);
        expect(mocks.rpc).not.toHaveBeenCalled();
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'CRM_CONTRACT_DENIED' } });
        expect((await GET(request(), params())).status).toBe(404);
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'CRM_ACTOR_DENIED' } });
        expect((await GET(request(), params())).status).toBe(404);
        expect((await GET(request(), params('not-a-uuid'))).status).toBe(404);
        expect(mocks.rpc).toHaveBeenCalledTimes(2);
        expect(mocks.render).not.toHaveBeenCalled();
    });

    it.each([null, 123, {}, '', '   '])('rejects non-exportable document text without throwing', async text => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, contract: { ...row, content_json: { text } } }, error: null });
        const response = await GET(request(), params());
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({ error: 'O contrato não possui texto válido para exportação.' });
        expect(mocks.render).not.toHaveBeenCalled();
    });

    it('preserves the document size and acceptance reconciliation guards', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, contract: { ...row, content_json: { text: 'x'.repeat(100001) } } }, error: null });
        expect((await GET(request(), params())).status).toBe(409);
        const acceptance = { actor_name: 'Name', actor_role: 'Role', accepted_at: '2026-01-01', document_hash: 'a'.repeat(64), matches_document: false };
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, contract: { ...row, acceptance } }, error: null });
        const response = await GET(request(), params());
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({ error: 'O comprovante precisa ser reconciliado.' });
        expect(mocks.render).not.toHaveBeenCalled();
    });

    it('renders a confirmed scoped contract and keeps the PDF response private', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, contract: row }, error: null });
        const response = await GET(request(), params(id.toUpperCase()));
        expect(response.status).toBe(200);
        expect(response.headers.get('Content-Type')).toBe('application/pdf');
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        expect(response.headers.get('X-CRM-Request-Id')).toBeTruthy();
        expect(await response.text()).toBe('synthetic pdf');
        expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('crm_read_contracts', { p_org: org, p_actor: actor, p_id: id });
        expect(mocks.render).toHaveBeenCalledOnce();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});

// ContractService imports the real admin module by its relative path.
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));

describe('contract PDF renderer failures', () => {
    it('returns a sanitized server failure and correlated telemetry without provider calls', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, contract: row }, error: null });
        mocks.render.mockRejectedValueOnce(new Error('private synthetic renderer detail'));
        const response = await GET(request(), params());
        const body = await response.text();
        const requestId = response.headers.get('X-CRM-Request-Id');
        const events = vi.mocked(console.error).mock.calls.map(([line]) => String(line));
        expect(response.status).toBe(500);
        expect(JSON.parse(body)).toEqual({ error: 'Não foi possível gerar o PDF.' });
        expect(requestId).toBeTruthy();
        expect(events).toContainEqual(expect.stringContaining(`"requestId":"${requestId}"`));
        expect(events).toContainEqual(expect.stringContaining('"status":500'));
        expect(body + JSON.stringify(events)).not.toContain('private synthetic renderer detail');
        expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('crm_read_contracts', { p_org: org, p_actor: actor, p_id: id });
        expect(mocks.render).toHaveBeenCalledOnce();
        expect(mocks.fetch).not.toHaveBeenCalled();
    });
});
