import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock=vi.hoisted(()=>({client:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:mock.client}));
import { UserService } from '../src/services/UserService';
import { SettingsService } from '../src/services/SettingsService';
import { adminProfilePatch, assignableRole, displayRole } from '../src/lib/profile-write-contract';
const ID='11111111-1111-4111-8111-111111111111',ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',OTHER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function chain(result:unknown) {
    const q:any={};
    for(const method of ['update','upsert','insert','select','eq'])q[method]=vi.fn(()=>q);
    q.maybeSingle=vi.fn(async()=>result);q.single=vi.fn(async()=>result);
    return q;
}
describe('administrative write contract',()=>{
    beforeEach(()=>vi.resetAllMocks());
    it.each([null,'administrator','__proto__','constructor',123,{},''])('rejects unknown role %j',role=>expect(assignableRole(role)).toBeNull());
    it('normalizes the UI alias without granting a role not in the server matrix',()=>{
        expect(assignableRole('sales')).toBe('vendedor');expect(assignableRole('support')).toBe('support');
        expect(displayRole('vendedor')).toBe('sales');expect(displayRole('support')).toBe('support');expect(displayRole('legacy')).toBe('legacy');
        expect(adminProfilePatch({name:'QA',roles:['sales','manager'],organization_id:OTHER,commission_rate:99})).toEqual({full_name:'QA',roles:['vendedor','manager'],role:'vendedor'});
    });
    it.each([{}, {role:'unknown'}, {roles:[]}, {roles:['sales','vendedor']}, {roles:['admin',null]}, {name:'A',full_name:'B'}, {name:42}, {status:'unknown'}, {organization_id:OTHER}])('rejects invalid/no writable payload %j',input=>expect(adminProfilePatch(input)).toBeNull());
    it.each([null,{success:true,id:OTHER,organization_id:ORG},{success:true,id:ID,organization_id:OTHER},{success:false,id:ID,organization_id:ORG}])('never reports administrative success for invalid receipts %j',async data=>{
        const rpc=vi.fn(async()=>({data,error:null}));mock.client.mockReturnValue({rpc});
        expect((await UserService.updateUserRole(ID,ORG,OTHER,'manager')).success).toBe(false);
        expect((await UserService.updateUserProfile(ID,ORG,OTHER,{name:'QA'})).success).toBe(false);
        expect(rpc).toHaveBeenCalledWith('crm_update_admin_profile_atomic',{p_org:ORG,p_actor:OTHER,p_target:ID,p_operation:'users.update_role',p_patch:{role:'manager'}});
    });
    it('preserves a verified receipt and maps both name aliases and roles',async()=>{
        const rpc=vi.fn(async()=>({data:{success:true,id:ID,organization_id:ORG},error:null}));mock.client.mockReturnValue({rpc});
        expect(await UserService.updateUserProfile(ID,ORG,OTHER,{name:'QA',roles:['sales','support']})).toEqual({success:true});
        expect(rpc).toHaveBeenCalledWith('crm_update_admin_profile_atomic',{p_org:ORG,p_actor:OTHER,p_target:ID,p_operation:'users.update',p_patch:{full_name:'QA',role:'vendedor',roles:['vendedor','support']}});
        expect(await UserService.updateUserRole(ID,ORG,OTHER,'support')).toEqual({success:true});
        expect(rpc).toHaveBeenLastCalledWith('crm_update_admin_profile_atomic',{p_org:ORG,p_actor:OTHER,p_target:ID,p_operation:'users.update_role',p_patch:{role:'support'}});
    });
    it('rejects unknown roles, invalid profiles and direct status changes before accessing the database',async()=>{
        expect((await UserService.updateUserRole(ID,ORG,OTHER,'__proto__')).success).toBe(false);
        expect((await UserService.updateUserProfile(ID,ORG,OTHER,{roles:[]})).success).toBe(false);
        expect((await UserService.updateUserProfile(ID,ORG,OTHER,{name:'QA',status:'inactive'})).success).toBe(false);
        expect(mock.client).not.toHaveBeenCalled();
    });
    it.each([null,{id:OTHER,organization_id:ORG},{id:ID,organization_id:OTHER}])('keeps own-profile receipt verification %j',async data=>{
        const q=chain({data,error:null});mock.client.mockReturnValue({from:()=>q});
        expect((await UserService.updateMyProfile(ID,ORG,{full_name:'QA'})).success).toBe(false);
        expect(q.eq).toHaveBeenCalledWith('id',ID);expect(q.eq).toHaveBeenCalledWith('organization_id',ORG);
        expect(q.select).toHaveBeenCalledWith('id,organization_id');
    });
    it.each([null,{success:true,id:ID,organization_id:OTHER,key:'organization'},{success:true,id:ID,organization_id:ORG,key:'other'},{success:false,id:ID,organization_id:ORG,key:'organization'}])('requires the organization settings receipt %j',async data=>{
        const rpc=vi.fn(async()=>({data,error:null}));mock.client.mockReturnValue({rpc});
        expect((await SettingsService.saveOrgSettings(ORG,OTHER,{name:'QA',support_email:''})).success).toBe(false);
    });
    it('returns true for correct organization settings receipt and derives actor from caller',async()=>{
        const rpc=vi.fn(async()=>({data:{success:true,id:ID,organization_id:ORG,key:'organization'},error:null}));mock.client.mockReturnValue({rpc});
        expect(await SettingsService.saveOrgSettings(ORG,OTHER,{name:'QA',support_email:''})).toEqual({success:true});
        expect(rpc).toHaveBeenCalledExactlyOnceWith('crm_save_organization_settings_atomic',{p_org:ORG,p_actor:OTHER,p_settings:{name:'QA',support_email:''}});
    });
    it('removes the obsolete direct invitation methods; the atomic invitation suite covers issuance and redemption',()=>{
        for(const name of ['createInvitation','validateInvitation','acceptInvitation']) expect(name in UserService).toBe(false);
    });
});
