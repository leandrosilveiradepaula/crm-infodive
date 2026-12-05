import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks = vi.hoisted(() => ({ admin: vi.fn(), permission: vi.fn() }));
vi.mock('@crm/back/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }));
vi.mock('@crm/back/lib/server-authorization', () => ({ requirePermission: mocks.permission }));
import { readOperationalReadiness } from '@crm/back/lib/operational-readiness';
import { GET } from '../src/app/api/health/route';
const ctx = { userId: '11111111-1111-4111-8111-111111111111', organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
const order = {success:true,order:['qualification','proposal','negotiation','won','lost'],revision:null,can_manage:true};
interface MockTable {
    select: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    limit: ReturnType<typeof vi.fn>;
    abortSignal: ReturnType<typeof vi.fn>;
}
function mockDb(rows: unknown = [], receipt: unknown = order, dbError: unknown = null, rpcError: unknown = null) {
    const table = {} as MockTable;
    table.select = vi.fn(() => table);
    table.eq = vi.fn(() => table);
    table.limit = vi.fn(() => table);
    table.abortSignal = vi.fn(async () => ({data: rows, error: dbError}));
    const rpc = vi.fn(() => ({abortSignal: vi.fn(async () => ({data: receipt, error: rpcError}))}));
    const from = vi.fn(() => table);
    mocks.admin.mockReturnValue({from,rpc});
    return {table,from,rpc};
}
describe('operational readiness', () => {
    beforeEach(() => { vi.resetAllMocks(); mocks.permission.mockResolvedValue(ctx); });
    it('requires the current administrative permission before privileged probes', async () => {
        mocks.permission.mockRejectedValue(new Error('synthetic private failure'));
        const response = await GET();
        expect(response.status).toBe(403);
        expect(mocks.permission).toHaveBeenCalledWith('audit:view');
        expect(mocks.admin).not.toHaveBeenCalled();
        expect(await response.json()).toEqual({error:'Acesso negado.'});
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        expect(response.headers.get('X-CRM-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
    });
    it('accepts an empty tenant, verifies actual scoped database and RPC', async () => {
        const db = mockDb();
        const response = await GET();
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({status:'ready',checks:{database:'ok',pipeline:'ok'}});
        expect(db.from).toHaveBeenCalledWith('deals');
        expect(db.table.eq).toHaveBeenCalledWith('organization_id',ctx.organizationId);
        expect(db.table.limit).toHaveBeenCalledWith(1);
        expect(db.table.abortSignal.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
        expect(db.rpc).toHaveBeenCalledWith('crm_read_pipeline_order',{p_org:ctx.organizationId,p_actor:ctx.userId});
    });
    it.each([
        { rows:[{id:'private',organization_id:'other'}], receipt:order, dbError:null, rpcError:null, checks:{database:'unavailable',pipeline:'ok'} },
        { rows:null, receipt:order, dbError:new Error('private database error'), rpcError:null, checks:{database:'unavailable',pipeline:'ok'} },
        { rows:[], receipt:null, dbError:null, rpcError:new Error('missing migration'), checks:{database:'ok',pipeline:'unavailable'} },
        { rows:[], receipt:{...order,can_manage:false}, dbError:null, rpcError:null, checks:{database:'ok',pipeline:'unavailable'} },
        { rows:[], receipt:{...order,order:['invented']}, dbError:null, rpcError:null, checks:{database:'ok',pipeline:'unavailable'} },
    ])('returns unavailable without disclosing the underlying failure %#', async ({rows,receipt,dbError,rpcError,checks}) => {
        mockDb(rows,receipt,dbError,rpcError);
        const response=await GET();
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({status:'unavailable',checks});
    });
    it('fails closed when the database client cannot initialize', async () => {
        mocks.admin.mockImplementation(() => {throw Error('private configuration');});
        expect(await readOperationalReadiness(ctx)).toEqual({status:'unavailable',checks:{database:'unavailable',pipeline:'unavailable'}});
    });
});
