import { beforeEach,describe,expect,it,vi } from 'vitest';

const mocks=vi.hoisted(()=>({session:vi.fn(),admin:vi.fn()}));
vi.mock('../src/lib/auth-server',()=>({requireSessionContext:mocks.session}));
vi.mock('../src/lib/supabase/admin',()=>({createAdminClient:mocks.admin}));
import { createServiceDeskTicket,listServiceDeskTickets,
  transitionServiceDeskTicket,listServiceDeskAccounts,listServiceDeskContracts,
  addServiceDeskComment,recordServiceDeskTime,
  listServiceDeskAttachments,getServiceDeskAttachmentUrl,getServiceDeskWorkspace,getServiceDeskTicketDetail,getServiceDeskAccountContext,assignServiceDeskTicket,acknowledgeServiceDeskEscalation
} from '../src/services/ServiceDeskService';

const USER='11111111-1111-4111-8111-111111111111';
const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACCOUNT='aaaaaaaa-1111-4111-8111-111111111111';
const CONTRACT='aaaaaaaa-2222-4222-8222-222222222222';
const TICKET='aaaaaaaa-3333-4333-8333-333333333333';

function setup(profile:unknown={id:USER,role:'support',status:'active',organization_id:ORG}) {
  const maybeSingle=vi.fn().mockResolvedValue({data:profile,error:null});
  const eq=vi.fn().mockReturnThis();
  const limit=vi.fn().mockResolvedValue({data:[{id:ACCOUNT,name:'CRM Account'}],error:null});
  const order=vi.fn().mockReturnValue({limit});
  const select=vi.fn().mockReturnValue({eq,maybeSingle,order,limit});
  const rpc=vi.fn().mockImplementation((name:string)=>{
    if(name==='crm_sd_list_tickets_v1')return Promise.resolve({data:[],error:null});
    if(name==='crm_sd_create_ticket_v1')return Promise.resolve({data:{id:TICKET,ticket_number:1},error:null});
    if(name==='crm_sd_transition_ticket_v1')return Promise.resolve({data:{id:TICKET,status:'open'},error:null});
    if(name==='crm_sd_add_comment_v1')return Promise.resolve({data:{id:CONTRACT,ticket_id:TICKET},error:null});
    if(name==='crm_sd_record_time_v1')return Promise.resolve({data:{id:CONTRACT,ticket_id:TICKET,minutes:15},error:null});
    return Promise.resolve({data:null,error:{message:'unexpected RPC'}});
  });
  const from=vi.fn().mockReturnValue({select});
  const client: { from: typeof from; rpc: typeof rpc; storage?: unknown } = { from, rpc };
  mocks.admin.mockReturnValue(client);
  return {client,rpc,eq,select,from};
}
describe('CRM-owned Service Desk server authorization',()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.session.mockResolvedValue({userId:USER,organizationId:ORG});});
  it('uses the current trusted CRM profile, never an input tenant or role',async()=>{
    const {rpc,eq}=setup();
    await createServiceDeskTicket({accountId:ACCOUNT,contractId:CONTRACT,subject:'Falha no backup',priority:'high'});
    expect(eq).toHaveBeenCalledWith('id',USER);
    expect(eq).toHaveBeenCalledWith('organization_id',ORG);
    expect(rpc).toHaveBeenCalledWith('crm_sd_create_ticket_v1',{
      p_actor:USER,p_organization:ORG,p_account:ACCOUNT,p_contract:CONTRACT,
      p_subject:'Falha no backup',p_description:null,p_priority:'high'
    });
  });
  it.each([
    [null], [{id:USER,role:'vendedor',status:'active',organization_id:ORG}],
    [{id:USER,role:'support',status:'inactive',organization_id:ORG}],
    [{id:USER,role:'admin',status:'active',organization_id:OTHER}],
    [{id:USER,role:'__proto__',status:'active',organization_id:ORG}]
  ])('denies absent, revoked, unknown or cross-tenant users',async(profile)=>{
    const {rpc}=setup(profile);
    await expect(listServiceDeskTickets()).rejects.toThrow('Forbidden');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('denies any call when CRM session fails',async()=>{
    mocks.session.mockRejectedValue(new Error('Unauthorized'));
    const {rpc}=setup();
    await expect(listServiceDeskAccounts()).rejects.toThrow('Unauthorized');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('rejects forged client-side account/contract IDs and malformed inputs',async()=>{
    const {rpc}=setup();
    await expect(createServiceDeskTicket({accountId:OTHER,contractId:'bad',subject:'ok',priority:'high'}))
      .rejects.toThrow('Invalid ticket request');
    await expect(listServiceDeskContracts('bad')).rejects.toThrow('Invalid CRM account');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('scopes comments and immutable work entries to the current CRM session',async()=>{
    const {rpc}=setup();
    await addServiceDeskComment({ticketId:TICKET,body:'  Return call  ',visibility:'internal'});
    await recordServiceDeskTime({ticketId:TICKET,minutes:15,description:'  Investigation  '});
    expect(rpc).toHaveBeenCalledWith('crm_sd_add_comment_v1',{
      p_actor:USER,p_organization:ORG,p_ticket:TICKET,
      p_body:'Return call',p_visibility:'internal'
    });
    expect(rpc).toHaveBeenCalledWith('crm_sd_record_time_v1',{
      p_actor:USER,p_organization:ORG,p_ticket:TICKET,
      p_minutes:15,p_description:'Investigation'
    });
  });
  it('rejects malformed comments and time before privileged RPC',async()=>{
    const {rpc}=setup();
    await expect(addServiceDeskComment({ticketId:TICKET,body:'',visibility:'internal'}))
      .rejects.toThrow('Invalid ticket comment');
    await expect(recordServiceDeskTime({ticketId:TICKET,minutes:0,description:'test'}))
      .rejects.toThrow('Invalid work time');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('authorizes attachment lookup through trusted CRM tenant',async()=>{
    const {rpc,client}=setup();
    rpc.mockImplementation((name:string)=>{
      if(name==='crm_sd_attachment_path_v1')return Promise.resolve({
        data:{object_key:'service-desk/'+ORG+'/'+TICKET+'/sample.pdf'},error:null
      });
      return Promise.resolve({data:[],error:null});
    });
    client.storage={from:()=>({
      createSignedUrl:vi.fn().mockResolvedValue({
        data:{signedUrl:'https://example.test/temporary'},error:null
      })
    })};
    await expect(getServiceDeskAttachmentUrl(CONTRACT))
      .resolves.toBe('https://example.test/temporary');
    expect(rpc).toHaveBeenCalledWith('crm_sd_attachment_path_v1',{
      p_actor:USER,p_organization:ORG,p_attachment:CONTRACT
    });
  });
  it('refuses cross-organization attachment paths before generating signed URLs',async()=>{
    const {rpc,client}=setup();
    const sign=vi.fn();
    client.storage={from:()=>({createSignedUrl:sign})};
    rpc.mockResolvedValue({data:{
      object_key:'service-desk/'+OTHER+'/'+TICKET+'/sample.pdf'},error:null
    });
    await expect(getServiceDeskAttachmentUrl(CONTRACT)).rejects.toThrow('Attachment forbidden');
    expect(sign).not.toHaveBeenCalled();
  });
  it('rejects invalid attachment IDs without privileged RPC',async()=>{
    const {rpc}=setup();
    await expect(listServiceDeskAttachments('invalid'))
      .rejects.toThrow('Invalid ticket');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('requires a complete workspace receipt and current server actor',async()=>{
    const {rpc}=setup();
    rpc.mockResolvedValue({data:{success:true,tickets:[],accounts:[{id:ACCOUNT,name:'QA'}],ticket_count:0,account_count:1},error:null});
    expect(await getServiceDeskWorkspace()).toEqual({tickets:[],accounts:[{id:ACCOUNT,name:'QA'}]});
    expect(rpc).toHaveBeenCalledWith('crm_sd_workspace_v2',{p_actor:USER,p_organization:ORG});
    rpc.mockResolvedValue({data:{success:true,tickets:[],accounts:[],ticket_count:1,account_count:0},error:null});
    await expect(getServiceDeskWorkspace()).rejects.toThrow();
  });
  it('rejects missing or inconsistent SLA review instead of fabricating no attention',async()=>{
    const {rpc}=setup();
    const t={id:TICKET,escalations_pending:0};
    const envelope={success:true,tickets:[t],accounts:[],ticket_count:1,account_count:0};
    rpc.mockResolvedValue({data:envelope,error:null});
    await expect(getServiceDeskWorkspace()).rejects.toThrow();
    const m={state:'overdue',due_at:'2026-01-01T00:00:00Z',evidence_at:null};
    const review={checked_at:'2026-01-02T00:00:00Z',needs_attention:false,first_response:m,update:m,resolution:m};
    rpc.mockResolvedValue({data:{...envelope,tickets:[{...t,sla_review:review}]},error:null});
    await expect(getServiceDeskWorkspace()).rejects.toThrow();
    rpc.mockResolvedValue({data:{...envelope,tickets:[{...t,sla_review:{...review,needs_attention:true}}]},error:null});
    await expect(getServiceDeskWorkspace()).resolves.toMatchObject({tickets:[{id:TICKET,sla_review:{needs_attention:true}}]});
  });
  it('blocks support acknowledgement and requires the exact managerial receipt',async()=>{
    const {rpc}=setup();
    await expect(acknowledgeServiceDeskEscalation(TICKET,CONTRACT)).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
    const manager=setup({id:USER,role:'manager',status:'active',organization_id:ORG});
    manager.rpc.mockResolvedValue({data:{success:true,id:CONTRACT,ticket_id:TICKET,acknowledged_at:'2026-11-30T12:00:00Z',acknowledged_by:USER,replayed:false},error:null});
    await expect(acknowledgeServiceDeskEscalation(TICKET,CONTRACT)).resolves.toMatchObject({id:CONTRACT});
    expect(manager.rpc).toHaveBeenCalledWith('crm_sd_acknowledge_escalation',{p_organization:ORG,p_actor:USER,p_ticket:TICKET,p_escalation:CONTRACT});
    manager.rpc.mockResolvedValue({data:{success:true,id:OTHER,ticket_id:TICKET},error:null});
    await expect(acknowledgeServiceDeskEscalation(TICKET,CONTRACT)).rejects.toThrow();
  });
  it('rejects wrong ticket and account context receipts',async()=>{
    const {rpc}=setup();
    rpc.mockResolvedValue({data:{success:true,id:OTHER,actor_id:USER,account_id:ACCOUNT},error:null});
    await expect(getServiceDeskTicketDetail(TICKET)).rejects.toThrow();
    rpc.mockResolvedValue({data:{success:true,account_id:OTHER,contracts:[],assets:[]},error:null});
    await expect(getServiceDeskAccountContext(ACCOUNT)).rejects.toThrow();
  });
  it('confirms assignment and rejects a mismatched server receipt',async()=>{
    const {rpc}=setup();
    rpc.mockResolvedValue({data:{success:true,id:TICKET,assignee_id:USER},error:null});
    await expect(assignServiceDeskTicket({id:TICKET,expected:null,assignee:USER})).resolves.toMatchObject({success:true});
    expect(rpc).toHaveBeenCalledWith('crm_sd_assign_ticket_v2',{p_actor:USER,p_organization:ORG,p_ticket:TICKET,p_expected:null,p_assignee:USER});
    rpc.mockResolvedValue({data:{success:true,id:TICKET,assignee_id:null},error:null});
    await expect(assignServiceDeskTicket({id:TICKET,expected:null,assignee:USER})).rejects.toThrow();
  });
  it('rejects false status confirmation instead of updating the UI',async()=>{
    const {rpc}=setup();
    rpc.mockResolvedValue({data:{id:TICKET,status:'closed'},error:null});
    await expect(transitionServiceDeskTicket({id:TICKET,expected:'new',next:'open'})).rejects.toThrow();
  });
  it('includes exact organization and expected-status CAS on transitions',async()=>{
    const {rpc}=setup();
    await transitionServiceDeskTicket({id:TICKET,expected:'new',next:'open'});
    expect(rpc).toHaveBeenCalledWith('crm_sd_transition_ticket_v1',{
      p_actor:USER,p_organization:ORG,p_ticket:TICKET,p_expected:'new',p_next:'open'
    });
  });
});
