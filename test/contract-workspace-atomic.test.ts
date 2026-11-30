import { beforeEach,describe,expect,it,vi } from 'vitest';
const mock=vi.hoisted(()=>({rpc:vi.fn(),session:vi.fn()}));
vi.mock('../src/lib/supabase/admin',()=>({createAdminClient:()=>({rpc:mock.rpc})}));
vi.mock('../src/lib/auth-server',()=>({requireSessionContext:mock.session}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
import { ContractService } from '../src/services/ContractService';
import { getContracts,acceptContract } from '../src/app/(dashboard)/contracts/actions';
const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ACTOR='11111111-1111-4111-8111-111111111111', ID='22222222-2222-4222-8222-222222222222';
const version='a'.repeat(64);
const row={id:ID,organization_id:ORG,title:'QA',company_name:'QA',value:10,status:'draft',type:'service',
    document_available:true,version_token:version,content_json:{text:'QA'},acceptance:null};
describe('contract workspace scoped receipts',()=>{
    beforeEach(()=>{vi.resetAllMocks();mock.session.mockResolvedValue({userId:ACTOR,organizationId:ORG});});
    it('loads the complete authorized collection using server identity',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,contracts:[row],count:1,can_create_standalone:true},error:null});
        expect((await getContracts())[0].id).toBe(ID);
        expect(mock.rpc).toHaveBeenCalledExactlyOnceWith('crm_read_contracts',{p_org:ORG,p_actor:ACTOR,p_id:null});
    });
    it.each([{count:2,contracts:[row]},{count:2,contracts:[row,row]},{count:1,contracts:[{...row,organization_id:'foreign'}]}])('rejects invalid list receipt',async payload=>{
        mock.rpc.mockResolvedValue({data:{success:true,can_create_standalone:true,...payload},error:null});
        await expect(getContracts()).rejects.toThrow();
    });
    it('does not query without session',async()=>{mock.session.mockRejectedValue(new Error('Unauthorized'));await expect(getContracts()).rejects.toThrow();expect(mock.rpc).not.toHaveBeenCalled();});
    it('rejects client status injection before creation',async()=>{
        await expect(ContractService.createContract(ACTOR,ORG,{title:'QA',status:'signed'})).rejects.toThrow();
        expect(mock.rpc).not.toHaveBeenCalled();
    });
    it('requires affirmative internal consent and current version',async()=>{
        expect((await acceptContract(ID,version,false)).success).toBe(false);
        expect((await acceptContract(ID,'',true)).success).toBe(false);
        expect(mock.rpc).not.toHaveBeenCalled();
    });
    it('rejects an edit receipt with a different document text',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,id:ID,contract:row},error:null});
        await expect(ContractService.updateContract(ACTOR,ORG,ID,version,{content_json:{text:'Revised document'}})).rejects.toThrow('Atualização do rascunho não confirmada.');
    });
    it('does not announce acceptance from a missing or inconsistent receipt',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,id:ID,contract:row},error:null});
        expect((await acceptContract(ID,version,true)).success).toBe(false);
    });
});
