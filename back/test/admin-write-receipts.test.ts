import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock=vi.hoisted(()=>({client:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:mock.client}));
import { UserService } from '../src/services/UserService';
import { SettingsService } from '../src/services/SettingsService';
import { adminProfilePatch, assignableRole, displayRole } from '../src/lib/profile-write-contract';
const ID='11111111-1111-4111-8111-111111111111',ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',OTHER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function chain(result:unknown) {
    const q:Record<string,ReturnType<typeof vi.fn>>={};
    for(const method of ['update','upsert','insert','select','eq'])q[method]=vi.fn(()=>q);
    q.maybeSingle=vi.fn(async()=>result);q.single=vi.fn(async()=>result);
    return q;
}
describe('administrative write contract',()=>{
    beforeEach(()=>vi.resetAllMocks());
    it.each([null,'administrator','__proto__','constructor',123,{},''])('rejects unknown role %j',role=>expect(assignableRole(role)).toBeNull());
    it('accepts only canonical FR-3 roles',()=>{
        expect(assignableRole('sales')).toBeNull();expect(assignableRole('support')).toBeNull();expect(assignableRole('manager')).toBeNull();
        expect(displayRole('vendedor')).toBe('vendedor');expect(displayRole('support')).toBe('support');expect(displayRole('legacy')).toBe('legacy');
        expect(adminProfilePatch({name:'QA',roles:['vendedor','operacoes'],organization_id:OTHER,commission_rate:99})).toEqual({full_name:'QA',roles:['vendedor','operacoes'],role:'vendedor'});
    });
    it.each([{}, {role:'unknown'}, {roles:[]}, {roles:['sales','vendedor']}, {roles:['admin',null]}, {name:'A',full_name:'B'}, {name:42}, {status:'unknown'}, {organization_id:OTHER}])('rejects invalid/no writable payload %j',input=>expect(adminProfilePatch(input,true)).toBeNull());
    it.each([null,{id:OTHER,organization_id:ORG},{id:ID,organization_id:OTHER}])('never reports success for a missing or mismatched receipt %j',async data=>{
        const q=chain({data,error:null});mock.client.mockReturnValue({from:()=>q});
        expect((await UserService.updateUserRole(ID,ORG,'manager')).success).toBe(false);
        expect((await UserService.updateUserProfile(ID,ORG,{name:'QA'})).success).toBe(false);
        expect((await UserService.updateMyProfile(ID,ORG,{full_name:'QA'})).success).toBe(false);
        expect(q.eq).toHaveBeenCalledWith('id',ID);expect(q.eq).toHaveBeenCalledWith('organization_id',ORG);
        expect(q.select).toHaveBeenCalledWith('id,organization_id');
    });
    it('preserves a verified receipt and maps both name aliases',async()=>{
        const q=chain({data:{id:ID,organization_id:ORG},error:null});mock.client.mockReturnValue({from:()=>q});
        expect(await UserService.updateUserProfile(ID,ORG,{name:'QA',roles:['vendedor','operacoes']})).toEqual({success:true});
        expect(q.update).toHaveBeenCalledWith(expect.objectContaining({full_name:'QA',role:'vendedor',roles:['vendedor','operacoes']}));
        expect(await UserService.updateUserRole(ID,ORG,'operacoes')).toEqual({success:true});
        expect(q.update).toHaveBeenLastCalledWith({role:'operacoes'});
    });
    it('rejects unknown roles and invalid profile data before accessing the database',async()=>{
        expect((await UserService.updateUserRole(ID,ORG,'__proto__')).success).toBe(false);
        expect((await UserService.updateUserProfile(ID,ORG,{roles:[]})).success).toBe(false);
        expect(mock.client).not.toHaveBeenCalled();
    });
    it.each([null,{id:ID,organization_id:OTHER,key:'organization'},{id:ID,organization_id:ORG,key:'other'}])('requires the organization settings receipt %j',async data=>{
        const q=chain({data,error:null});mock.client.mockReturnValue({from:()=>q});
        expect((await SettingsService.saveOrgSettings(ORG,{name:'QA',support_email:''})).success).toBe(false);
    });
    it('returns true for the correct organization settings receipt',async()=>{
        const q=chain({data:{id:ID,organization_id:ORG,key:'organization'},error:null});mock.client.mockReturnValue({from:()=>q});
        expect(await SettingsService.saveOrgSettings(ORG,{name:'QA',support_email:''})).toEqual({success:true});
    });
    it('does not create invitations if profile lookup fails or matches an existing identity',async()=>{
        for(const result of [{data:null,error:{code:'offline'}},{data:{id:ID},error:null}]){
            const q=chain(result),from=vi.fn(()=>q);mock.client.mockReturnValue({from});
            expect((await UserService.createInvitation('qa@example.invalid','vendedor',ORG,ID)).success).toBe(false);
            expect(from).toHaveBeenCalledTimes(1);expect(q.insert).not.toHaveBeenCalled();
        }
    });
    it('uses canonical roles for new invitations and rejects missing/foreign receipts',async()=>{
        const profile=chain({data:null,error:null});
        for(const data of [null,{id:ID,organization_id:OTHER,role:'vendedor'},{id:ID,organization_id:ORG,role:'admin'},{id:ID,organization_id:ORG,role:'vendedor'}]){
            const invite=chain({data,error:null});mock.client.mockReturnValue({from:(table:string)=>table==='profiles'?profile:invite});
            const result=await UserService.createInvitation('qa@example.invalid','vendedor',ORG,ID);
            expect(result.success).toBe(data?.organization_id===ORG&&data?.role==='vendedor');
            expect(invite.insert).toHaveBeenCalledWith(expect.objectContaining({role:'vendedor',organization_id:ORG,invited_by:ID}));
        }
    });
});
