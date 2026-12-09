import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock=vi.hoisted(()=>({client:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:mock.client}));
import { UserService } from '../src/services/UserService';
import { SettingsService } from '../src/services/SettingsService';
const ID='11111111-1111-4111-8111-111111111111',ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',OTHER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function chain(result:unknown) {
    const q:Record<string,ReturnType<typeof vi.fn>>={};
    for(const method of ['update','upsert','insert','select','eq'])q[method]=vi.fn(()=>q);
    q.maybeSingle=vi.fn(async()=>result);q.single=vi.fn(async()=>result);
    return q;
}
describe('administrative write contract',()=>{
    beforeEach(()=>vi.resetAllMocks());
    it.each([null,{id:OTHER,organization_id:ORG},{id:ID,organization_id:OTHER}])('never reports success for a missing or mismatched receipt %j',async data=>{
        const q=chain({data,error:null});mock.client.mockReturnValue({from:()=>q});
        expect((await UserService.updateMyProfile(ID,ORG,{full_name:'QA'})).success).toBe(false);
        expect(q.eq).toHaveBeenCalledWith('id',ID);expect(q.eq).toHaveBeenCalledWith('organization_id',ORG);
        expect(q.select).toHaveBeenCalledWith('id,organization_id');
    });
    it.each([null,{id:ID,organization_id:OTHER,key:'organization'},{id:ID,organization_id:ORG,key:'other'}])('requires the organization settings receipt %j',async data=>{
        const q=chain({data,error:null});mock.client.mockReturnValue({from:()=>q});
        expect((await SettingsService.saveOrgSettings(ORG,{name:'QA',support_email:''})).success).toBe(false);
    });
    it('returns true for the correct organization settings receipt',async()=>{
        const q=chain({data:{id:ID,organization_id:ORG,key:'organization'},error:null});mock.client.mockReturnValue({from:()=>q});
        expect(await SettingsService.saveOrgSettings(ORG,{name:'QA',support_email:''})).toEqual({success:true});
    });
});
