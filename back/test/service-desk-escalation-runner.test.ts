import {describe,it,expect,vi} from 'vitest';
import {runServiceDeskEscalations} from '../scripts/lib/service-desk-escalations.mjs';
const org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',actor='11111111-1111-4111-8111-111111111111',ticket='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const args={organizationId:org,actorId:actor,recipientId:actor};
const item={ticket_id:ticket,milestone:'first_response',due_at:'2026-11-30T12:00:00Z'};
const plan={success:true,recipient_id:actor,count:1,has_more:false,items:[item]};
const receipt={success:true,status:'recorded',id,ticket_id:ticket,milestone:item.milestone,recipient_id:actor,replayed:false};
describe('Service Desk escalation runner',()=>{
    it('plans without writes by default',async()=>{
        const rpc=vi.fn().mockResolvedValue({data:plan,error:null});
        expect(await runServiceDeskEscalations({rpc},args)).toMatchObject({mode:'report',planned:1,recorded:0});
        expect(rpc).toHaveBeenCalledTimes(1);
    });
    it('counts replay independently from a new escalation',async()=>{
        const rpc=vi.fn().mockResolvedValueOnce({data:plan,error:null}).mockResolvedValueOnce({data:{...receipt,replayed:true},error:null});
        expect(await runServiceDeskEscalations({rpc},{...args,apply:true})).toMatchObject({recorded:0,replayed:1});
    });
    it('rejects an ambiguous receipt and duplicate plan',async()=>{
        const rpc=vi.fn().mockResolvedValueOnce({data:plan,error:null}).mockResolvedValueOnce({data:{...receipt,ticket_id:id},error:null});
        expect(await runServiceDeskEscalations({rpc},{...args,apply:true})).toMatchObject({recorded:0,unconfirmed:1});
        rpc.mockResolvedValueOnce({data:{...plan,count:2,items:[item,item]},error:null});
        await expect(runServiceDeskEscalations({rpc},{...args,apply:true})).rejects.toThrow();
    });
});
