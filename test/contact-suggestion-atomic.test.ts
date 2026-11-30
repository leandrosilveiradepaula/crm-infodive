import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked=vi.hoisted(()=>({requireSessionContext:vi.fn(),rpc:vi.fn(),from:vi.fn(),revalidate:vi.fn()}));
vi.mock('@/lib/auth-server',()=>({requireSessionContext:mocked.requireSessionContext}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({rpc:mocked.rpc,from:mocked.from})}));
vi.mock('next/cache',()=>({revalidatePath:mocked.revalidate}));

import { approveContactSuggestion, rejectContactSuggestion, ignoreContactForever } from '../src/app/(dashboard)/contacts/suggestions-actions';

const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR='11111111-1111-4111-8111-111111111111';
const ID='22222222-2222-4222-8222-222222222222';
const ACCOUNT='33333333-3333-4333-8333-333333333333';
const NEW={name:'QA',cnpj:'87654321000123',ie:'QA'};

describe('contact suggestion privileged action boundary',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocked.requireSessionContext.mockResolvedValue({userId:ACTOR,organizationId:ORG});
  });

  it('uses the trusted actor and binds the chosen account without accepting caller contact fields',async()=>{
    mocked.rpc.mockResolvedValue({data:{success:true,id:ID,action:'approve'},error:null});
    await expect(approveContactSuggestion(ID,{account_id:'foreign',organization_id:'foreign',name:'forged'},ACCOUNT,false,NEW)).resolves.toBe(true);
    expect(mocked.rpc).toHaveBeenCalledExactlyOnceWith('crm_resolve_contact_suggestion',
      {p_org:ORG,p_actor:ACTOR,p_suggestion:ID,p_action:'approve',p_account:ACCOUNT,p_new_account:null});
    expect(mocked.from).not.toHaveBeenCalled();
  });

  it('passes only the new-account intent and never binds a second account',async()=>{
    mocked.rpc.mockResolvedValue({data:{success:true,id:ID,action:'approve'},error:null});
    await approveContactSuggestion(ID,{},ACCOUNT,true,NEW);
    expect(mocked.rpc).toHaveBeenCalledExactlyOnceWith('crm_resolve_contact_suggestion',
      {p_org:ORG,p_actor:ACTOR,p_suggestion:ID,p_action:'approve',p_account:null,p_new_account:NEW});
  });

  it('ignores the forged caller email and requires the stored-suggestion receipt',async()=>{
    mocked.rpc.mockResolvedValue({data:{success:true,id:ID,action:'ignore'},error:null});
    await expect(ignoreContactForever(ID,'unrelated@example.invalid')).resolves.toBe(true);
    expect(mocked.rpc).toHaveBeenCalledExactlyOnceWith('crm_resolve_contact_suggestion',
      {p_org:ORG,p_actor:ACTOR,p_suggestion:ID,p_action:'ignore',p_account:null,p_new_account:null});
  });

  it.each([{data:null,error:null},{data:{success:true,id:ACCOUNT,action:'reject'},error:null},
    {data:{success:true,id:ID,action:'approve'},error:null},{data:null,error:{message:'CRM_SUGGESTION_CONFLICT'}}])(
      'fails closed for an invalid receipt or RPC failure',async(response)=>{
      mocked.rpc.mockResolvedValue(response);
      await expect(rejectContactSuggestion(ID)).rejects.toThrow();
      expect(mocked.revalidate).not.toHaveBeenCalled();
    });

  it('rejects a revoked session without database writes',async()=>{
    mocked.requireSessionContext.mockRejectedValue(new Error('Unauthorized'));
    await expect(rejectContactSuggestion(ID)).rejects.toThrow('Unauthorized');
    expect(mocked.rpc).not.toHaveBeenCalled();
  });
});
