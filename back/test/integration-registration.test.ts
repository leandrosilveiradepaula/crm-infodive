import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({admin:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:mocks.admin}));
import {normalizeWebhookDraft,listIntegrations,listApiKeys,listWebhooks,mutateRegistration} from '../src/lib/integration-registration';
const ctx={userId:'11111111-1111-4111-8111-111111111111',organizationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};
const id='22222222-2222-4222-8222-222222222222';
interface MockQueryChain {
    select: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    limit: ReturnType<typeof vi.fn>;
}
function query(data:unknown,error:unknown=null){
    const chain={} as MockQueryChain;
    for(const method of ['select','eq','order'] as const)chain[method]=vi.fn(()=>chain);
    chain.limit=vi.fn(async()=>({data,error}));
    return chain;
}
describe('integration registration integrity',()=>{
    beforeEach(()=>vi.resetAllMocks());
    it('normalizes a draft without declaring network safety',()=>{
        expect(normalizeWebhookDraft({url:'https://example.invalid/hook',events:['deal.updated','deal.created']})).toEqual({url:'https://example.invalid/hook',events:['deal.created','deal.updated']});
    });
    it.each(['http://example.invalid','https://user:pass@example.invalid','https://example.invalid/?token=x','https://example.invalid/#secret','https://127.0.0.1','https://foo.local','https://example.invalid:444'])('rejects unsafe registration %s',url=>{
        expect(()=>normalizeWebhookDraft({url,events:['deal.created']})).toThrow();
    });
    it('does not accept an unsupported event',()=>{
        expect(()=>normalizeWebhookDraft({url:'https://example.invalid',events:['arbitrary']})).toThrow();
    });
    it('projects no provider config, key prefix or webhook path',async()=>{
        const q1=query([{id,organization_id:ctx.organizationId,name:'Provider',provider:'qa',status:'connected',config_json:{secret:'synthetic'}}]);
        const q2=query([{id,organization_id:ctx.organizationId,name:'Key',status:'active',token_prefix:'synthetic-secret'}]);
        const q3=query([{id,organization_id:ctx.organizationId,url:'https://example.invalid/private?token=synthetic',events:['deal.created'],status:'active',configuration_version:0,secret:'synthetic'}]);
        mocks.admin.mockReturnValue({from:vi.fn((table:string)=>table==='integrations'?q1:table==='api_keys'?q2:q3)});
        const data=await Promise.all([listIntegrations(ctx),listApiKeys(ctx),listWebhooks(ctx)]);
        expect(JSON.stringify(data)).not.toContain('synthetic');
        expect(data[2][0]).toMatchObject({destination:'https://example.invalid',draft:false,canDelete:false});
        for(const q of [q1,q2,q3])expect(q.eq).toHaveBeenCalledWith('organization_id',ctx.organizationId);
    });
    it('fails closed on cross-tenant response and unavailable data',async()=>{
        mocks.admin.mockReturnValue({from:vi.fn(()=>query([{id,organization_id:'other'}]))});
        await expect(listApiKeys(ctx)).rejects.toThrow();
        mocks.admin.mockReturnValue({from:vi.fn(()=>query(null,Error('offline')))});
        await expect(listWebhooks(ctx)).rejects.toThrow();
    });
    it('requires a receipt of the exact scoped operation',async()=>{
        const rpc=vi.fn().mockResolvedValue({data:{success:true,id,kind:'webhook',status:'inactive'},error:null});
        mocks.admin.mockReturnValue({rpc});
        expect(await mutateRegistration(ctx,'webhook','pause',id,{},'inactive')).toEqual({success:true,id,status:'inactive'});
        expect(rpc).toHaveBeenCalledWith('crm_manage_integration_registration',{p_org:ctx.organizationId,p_actor:ctx.userId,p_kind:'webhook',p_mode:'pause',p_id:id,p_fields:{}});
        rpc.mockResolvedValue({data:{success:true,id:'33333333-3333-4333-8333-333333333333',kind:'webhook',status:'inactive'},error:null});
        await expect(mutateRegistration(ctx,'webhook','pause',id,{},'inactive')).rejects.toThrow();
    });
});
