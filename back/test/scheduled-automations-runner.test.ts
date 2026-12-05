import {describe,expect,it,vi} from 'vitest';
import {runScheduledAutomations} from '../scripts/lib/scheduled-automations.mjs';
const org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',actor='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222',deal='33333333-3333-4333-8333-333333333333',receipt='44444444-4444-4444-8444-444444444444';
const item={automation_id:id,deal_id:deal,revision:'a'.repeat(64)},plan={success:true,day:'2026-11-30',count:1,has_more:false,items:[item]};
const args={organizationId:org,actorId:actor};
describe('scheduled automation runner',()=>{
  it('defaults to report only',async()=>{
    const rpc=vi.fn().mockResolvedValue({data:plan,error:null});
    expect(await runScheduledAutomations({rpc},args)).toMatchObject({mode:'report',planned:1,tasksCreated:0});
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('does not count a replay as a new task',async()=>{
    const rpc=vi.fn().mockResolvedValueOnce({data:plan,error:null}).mockResolvedValueOnce({data:{success:true,day:plan.day,status:'success',reason:null,action_count:1,receipt_id:receipt,replayed:true},error:null});
    expect(await runScheduledAutomations({rpc},{...args,apply:true})).toMatchObject({successful:1,replayed:1,tasksCreated:0});
  });
  it('marks ambiguous responses unconfirmed rather than successful',async()=>{
    const rpc=vi.fn().mockResolvedValueOnce({data:plan,error:null}).mockResolvedValueOnce({data:{success:true,day:plan.day,status:'success',action_count:0},error:null});
    expect(await runScheduledAutomations({rpc},{...args,apply:true})).toMatchObject({successful:0,unconfirmed:1,tasksCreated:0});
  });
  it('rejects duplicate candidates before a write',async()=>{
    const rpc=vi.fn().mockResolvedValue({data:{...plan,count:2,items:[item,item]},error:null});
    await expect(runScheduledAutomations({rpc},{...args,apply:true})).rejects.toThrow();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
