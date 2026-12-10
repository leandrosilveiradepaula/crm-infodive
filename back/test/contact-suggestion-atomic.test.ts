import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked=vi.hoisted(()=>({requireSessionContext:vi.fn(),rpc:vi.fn(),from:vi.fn()}));
vi.mock('../src/lib/auth-server',()=>({requireSessionContext:mocked.requireSessionContext}));
vi.mock('../src/lib/supabase/admin',()=>({createAdminClient:()=>({rpc:mocked.rpc,from:mocked.from})}));

import { handleContactsApi, rejectContactSuggestion, ignoreContactForever } from '../src/api/contacts';

const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR='11111111-1111-4111-8111-111111111111';
const ID='22222222-2222-4222-8222-222222222222';
const ACCOUNT='33333333-3333-4333-8333-333333333333';

describe('contact suggestion privileged action boundary',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocked.requireSessionContext.mockResolvedValue({userId:ACTOR,organizationId:ORG});
  });

  it.each(['approveContactSuggestion','getAccountsForSelect'])(
    'does not expose %s until Story 10.6 moves approval to the new database',async(op)=>{
    const response=await handleContactsApi(new Request('https://contacts.synthetic.invalid/api/crm/contacts',
      {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,args:[ID,{},ACCOUNT,false,{}]})}));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ok:false,error:{code:'CRM_NOT_FOUND'}});
    expect(mocked.rpc).not.toHaveBeenCalled();
    expect(mocked.from).not.toHaveBeenCalled();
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
    });

  it('rejects a revoked session without database writes',async()=>{
    mocked.requireSessionContext.mockRejectedValue(new Error('Unauthorized'));
    await expect(rejectContactSuggestion(ID)).rejects.toThrow('Unauthorized');
    expect(mocked.rpc).not.toHaveBeenCalled();
  });
});
