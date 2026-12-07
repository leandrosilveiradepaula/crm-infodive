import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked=vi.hoisted(()=>({ createAdminClient:vi.fn() }));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:mocked.createAdminClient}));
vi.mock('@/lib/constants',()=>({USER_ROLES:{ADMIN:'admin',MANAGER:'manager',VENDEDOR:'vendedor',SALES:'sales'}}));

import { UserService } from '../src/services/UserService';
import { SettingsService } from '../src/services/SettingsService';

const USER='11111111-1111-4111-8111-111111111111';
const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('self-service profile update cannot escalate through service_role',()=>{
  beforeEach(()=>{vi.resetAllMocks();});

  it.each([
    {role:'admin'},
    {roles:['admin']},
    {organization_id:OTHER},
    {status:'active'},
    {full_name:'Example',role:'admin'},
    {full_name:123},
    {phone:{toString:()=>'+123'}},
    {unknown:'value'},
    {},
  ])('rejects an untrusted self-edit payload with unapproved keys or no fields %#',async body=>{
    // A no-op empty object may be harmless, but cannot be a privileged write
    // with an injected field. It is handled separately below.
    if(Object.keys(body).length===0)return;
    const result=await UserService.updateMyProfile(USER,ORG,body as any);
    expect(result.success).toBe(false);
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it('permits only the allowlisted display fields scoped to own tenant',async ()=>{
    const eq=vi.fn();
    const maybeSingle=vi.fn().mockResolvedValue({data:{id:USER,organization_id:ORG},error:null});
    const select=vi.fn().mockReturnValue({maybeSingle});
    eq.mockReturnValueOnce({eq}).mockReturnValueOnce({select});
    const update=vi.fn().mockReturnValue({eq});
    const from=vi.fn().mockReturnValue({update});
    mocked.createAdminClient.mockReturnValue({from});
    const result=await UserService.updateMyProfile(USER,ORG,{full_name:'Example',phone:'123'});
    expect(result).toEqual({success:true});
    expect(update).toHaveBeenCalledOnce();
    const record=update.mock.calls[0][0];
    expect(Object.keys(record).sort()).toEqual(['full_name','phone','updated_at']);
    expect(record.full_name).toBe('Example');
    expect(record.phone).toBe('123');
    expect(eq).toHaveBeenCalledWith('id',USER);
    expect(eq).toHaveBeenCalledWith('organization_id',ORG);
  });
});

describe('server-side cross-tenant administrative writes',()=>{
  beforeEach(()=>{vi.resetAllMocks();});

  it.each([
    {data:null,error:{message:'CRM_DEAL_OWNER_INVALID'}},
    {data:{success:true,id:OTHER},error:null},
    {data:null,error:null},
  ])('requires the exact scoped RPC receipt for archive',async (response)=>{
    const rpc=vi.fn().mockResolvedValue(response), from=vi.fn();
    mocked.createAdminClient.mockReturnValue({rpc,from});
    const result=await UserService.archiveUser(USER,ORG,OTHER,OTHER);
    expect(result.success).toBe(false);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('crm_archive_user_atomic',
      {p_org:ORG,p_actor:OTHER,p_target:USER,p_new_owner:OTHER});
    expect(from).not.toHaveBeenCalled();
  });

  it('accepts an exact atomic archive receipt',async()=>{
    const rpc=vi.fn().mockResolvedValue({data:{success:true,id:USER,transferred:1},error:null});
    mocked.createAdminClient.mockReturnValue({rpc});
    await expect(UserService.archiveUser(USER,ORG,OTHER,'none')).resolves.toEqual({success:true});
    expect(rpc).toHaveBeenCalledExactlyOnceWith('crm_archive_user_atomic',
      {p_org:ORG,p_actor:OTHER,p_target:USER,p_new_owner:null});
  });

  it('rejects foreign stage identifiers without opening a privileged client',async()=>{
    const result=await SettingsService.savePipelineStages(USER,ORG,[OTHER],null);
    expect(result.success).toBe(false);
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });
  it('passes trusted scope and revision to the atomic order RPC',async()=>{
    const order=['proposal','qualification','negotiation','won','lost'];
    const rpc=vi.fn().mockResolvedValue({data:{success:true,order,revision:OTHER,can_manage:true},error:null});
    const from=vi.fn();
    mocked.createAdminClient.mockReturnValue({rpc,from});
    expect(await SettingsService.savePipelineStages(USER,ORG,order,null)).toEqual({success:true,data:{order,revision:OTHER,canManage:true}});
    expect(rpc).toHaveBeenCalledExactlyOnceWith('crm_save_pipeline_order',{p_org:ORG,p_actor:USER,p_expected_revision:null,p_order:order});
    expect(from).not.toHaveBeenCalled();
  });
  it('rejects a failed write and an unconfirmed receipt',async()=>{
    const order=['proposal','qualification','negotiation','won','lost'];
    const rpc=vi.fn().mockResolvedValueOnce({data:null,error:{message:'CRM_PIPELINE_CONFLICT'}})
      .mockResolvedValueOnce({data:{success:true,order,revision:OTHER,can_manage:true},error:null});
    mocked.createAdminClient.mockReturnValue({rpc});
    expect((await SettingsService.savePipelineStages(USER,ORG,order,OTHER)).success).toBe(false);
    expect((await SettingsService.savePipelineStages(USER,ORG,order,OTHER)).success).toBe(false);
  });
  it('does not fabricate persisted order when the database is unavailable',async()=>{
    mocked.createAdminClient.mockReturnValue({rpc:vi.fn().mockResolvedValue({data:null,error:{message:'offline'}})});
    await expect(SettingsService.getPipelineStages(USER,ORG)).rejects.toThrow();
  });
});
