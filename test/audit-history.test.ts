import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseAuditPage, parseAuditQuery, defaultAuditFilters } from '../src/lib/audit-history';
const m=vi.hoisted(()=>({ permission:vi.fn(), db:vi.fn(), rpc:vi.fn() }));
vi.mock('@/lib/server-authorization',()=>({requirePermission:m.permission}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:m.db}));
import { getAuditLogs } from '../src/app/(dashboard)/settings/audit-actions';
const org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',actor='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const stamp='2026-12-07T20:01:02.123456+00:00';
const row=(n:number)=>({id:`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`,organization_id:org,user_name:'QA',action:'admin.test.committed',details:null,category:'security',created_at:stamp,ip_address:'0.0.0.0'});
const page=(items:unknown[]=[],more=false)=>({success:true,organization_id:org,as_of:stamp,items,has_more:more});
describe('audit history validated requests and receipts',()=>{
  it('uses honest default and literal search including punctuation',()=>{
    expect(parseAuditQuery()).toEqual(defaultAuditFilters);
    expect(parseAuditQuery({...defaultAuditFilters,search:'  A_%*()  '})).toEqual({...defaultAuditFilters,search:'A_%*()'});
  });
  it.each([{...defaultAuditFilters,organizationId:org},{...defaultAuditFilters,period:'365'},{...defaultAuditFilters,category:'bogus'},{...defaultAuditFilters,search:'x'.repeat(121)},{...defaultAuditFilters,search:'x\n'},{...defaultAuditFilters,before:{id:actor,at:stamp}},{...defaultAuditFilters,asOf:stamp,before:{id:'bad',at:stamp}},{...defaultAuditFilters,asOf:stamp,before:{id:actor,at:null}}])('rejects invalid query %#',input=>expect(()=>parseAuditQuery(input)).toThrow());
  it('preserves microsecond cursor and permits undated all-history cursor',()=>{
    expect(parseAuditQuery({...defaultAuditFilters,asOf:stamp,before:{id:actor,at:stamp}}).before?.at).toBe(stamp);
    expect(parseAuditQuery({...defaultAuditFilters,period:'all',asOf:stamp,before:{id:actor,at:null}}).before?.at).toBeNull();
  });
  it('separates true empty and unknown IP, returns precise last cursor',()=>{
    expect(parseAuditPage(page(),org)).toEqual({logs:[],asOf:stamp,next:null});
    const records=Array.from({length:50},(_,i)=>row(i+1));const p=parseAuditPage(page(records,true),org);
    expect(p.logs[0].ip).toBeNull();expect(p.next).toEqual({id:records[49].id,at:stamp});
    expect(p.logs[0]).not.toHaveProperty('organization_id');
  });
  it.each([page([row(1),row(1)]),page([{...row(1),organization_id:actor}]),page([row(1)],true),page(Array.from({length:51},(_,i)=>row(i))),{...page(),organization_id:actor},null])('rejects unconfirmed result %#',value=>expect(()=>parseAuditPage(value,org)).toThrow());
});
describe('audit Server Action actual boundary',()=>{
  beforeEach(()=>{vi.resetAllMocks();m.permission.mockResolvedValue({userId:actor,organizationId:org});m.db.mockReturnValue({rpc:m.rpc});});
  it('passes only server-derived actor and tenant, fixed filter fields',async()=>{
    m.rpc.mockResolvedValue({data:page(),error:null});
    await expect(getAuditLogs({...defaultAuditFilters,search:'qa_%'})).resolves.toMatchObject({logs:[]});
    expect(m.permission).toHaveBeenCalledWith('audit:view');
    expect(m.rpc).toHaveBeenCalledWith('crm_read_audit_history',{p_org:org,p_actor:actor,p_period:'30',p_category:'all',p_search:'qa_%',p_as_of:null,p_before_at:null,p_before_id:null});
  });
  it('denies caller before privileged database access',async()=>{
    m.permission.mockRejectedValue(new Error('Forbidden'));await expect(getAuditLogs()).rejects.toThrow('Forbidden');expect(m.db).not.toHaveBeenCalled();
  });
  it('rejects database errors instead of returning an empty history',async()=>{
    m.rpc.mockResolvedValue({data:null,error:{message:'raw private error'}});await expect(getAuditLogs()).rejects.toThrow('Não foi possível consultar a auditoria.');
  });
});
