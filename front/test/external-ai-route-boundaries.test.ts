import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mock=vi.hoisted(()=>({session:vi.fn(),rpc:vi.fn(),workspace:vi.fn()}));
vi.mock('@crm/back/lib/auth-server',()=>({requireSessionContext:mock.session}));
vi.mock('@crm/back/lib/supabase/admin',()=>({createAdminClient:()=>({rpc:mock.rpc})}));
vi.mock('@crm/back/services/ActivityAiService',()=>({ActivityAiService:{workspace:mock.workspace}}));
vi.mock('@crm/back/lib/operational-telemetry', async () => await import('../../back/src/lib/operational-telemetry'));
import { POST as enrich } from '../src/app/api/gemini/enrich/route';
import { POST as extract } from '../src/app/api/gemini/extract/route';
import { POST as company } from '../src/app/api/gemini/parse-company/route';
import { POST as signature } from '../src/app/api/gemini/parse-signature/route';
import { POST as specs } from '../src/app/api/gemini/specs/route';
import { POST as customerImport } from '../src/app/api/customers/import/route';
import { POST as proposal } from '../src/app/api/gemini/proposal/route';
import { POST as analyze } from '../src/app/api/gemini/analyze-deal/route';
import { GET as models } from '../src/app/api/gemini/models/route';
import { POST as recommendations } from '../src/app/api/gemini/suggest-activities/route';
const ID='11111111-1111-4111-8111-111111111111',ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const handlers=[enrich,extract,company,signature,specs,customerImport,proposal,analyze,models,recommendations];
const request=(body:unknown)=>new Request('http://localhost/api/test',{method:'POST',body:JSON.stringify(body)});
const response=(value:unknown,finishReason='STOP')=>Response.json({candidates:[{finishReason,content:{parts:[{text:JSON.stringify(value)}]}}]});
const allFeatures='lead-enrichment,product-extraction,company-extraction,signature-extraction,hardware-specs,customer-import,proposal-content,model-list';
describe('CRM external route guard and correlation',()=>{
    let provider:ReturnType<typeof vi.fn>;
    beforeEach(()=>{
        vi.resetAllMocks();vi.spyOn(console,'info').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});
        mock.session.mockResolvedValue({userId:ID,organizationId:ORG});
        provider=vi.fn();vi.stubGlobal('fetch',provider);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES','');vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS','false');
        vi.stubEnv('CRM_GEMINI_MODEL','gemini-test-configured');vi.stubEnv('GEMINI_API_KEY','synthetic');
    });
    afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
    it('denies all ten handlers for a revoked session and never calls provider or RPC',async()=>{
        mock.session.mockRejectedValue(Error('revoked'));
        for(const handle of handlers){const res=await handle(request({}));expect(res.status).toBe(401);expect(res.headers.get('X-CRM-Request-Id')).toMatch(/^[a-f0-9-]{36}$/i);}
        expect(provider).not.toHaveBeenCalled();expect(mock.rpc).not.toHaveBeenCalled();expect(mock.workspace).not.toHaveBeenCalled();
    });
    it('keeps all nine external handlers disabled by default, including analysis',async()=>{
        for(const handle of handlers.slice(0,-1)){const res=await handle(request({}));expect(res.status).toBe(503);}
        expect(provider).not.toHaveBeenCalled();expect(mock.rpc).not.toHaveBeenCalled();
    });
    it('uses the configured model for all six draft-generation handlers, never retries and returns correlation',async()=>{
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES',allFeatures);
        const cases:[typeof enrich,unknown,unknown][]=[
            [enrich,{company:'QA'},{summary:'Draft',tags:[],talking_points:[]}],
            [extract,{imageData:'YWJj',mimeType:'image/png'},[{sku:'QA',name:'Produto QA',quantity:1,unit_price:1,total:1}]],
            [company,{text:'QA'},{name:'Empresa QA'}],
            [signature,{signature:'QA'},{name:'Contato QA'}],
            [specs,{products:[{name:'QA'}]},[{label:'RAM',value:'16 GB'}]],
            [customerImport,{fileName:'qa.csv',fileContent:'qa',contentType:'text/csv'},{mappedData:[{name:'Empresa QA',cnpj:'123'}],stats:{totalDetected:1,confidenceScore:0.9}}],
        ];
        for(const [handle,input,output] of cases){
            provider.mockReset();provider.mockResolvedValueOnce(response(output));
            const res=await handle(request(input));expect(res.status).toBe(200);expect(res.headers.get('X-CRM-Request-Id')).toBeTruthy();expect(provider).toHaveBeenCalledTimes(1);
            const [url,options]=provider.mock.calls[0];expect(url).toContain('/gemini-test-configured:generateContent');expect(options.redirect).toBe('error');expect(JSON.parse(options.body).generationConfig.maxOutputTokens).toBeGreaterThan(0);
        }
    });
    it('rejects oversized or malformed input before provider access and preserves bounded local recommendations',async()=>{
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES',allFeatures);
        expect((await company(request({text:'a'.repeat(4200001)}))).status).toBe(413);
        expect((await analyze(request({dealId:ID}))).status).toBe(503);
        expect((await recommendations(request({force:true,dealId:'x'.repeat(1001)}))).status).toBe(413);
        expect(provider).not.toHaveBeenCalled();expect(mock.workspace).not.toHaveBeenCalled();
        mock.workspace.mockResolvedValue({recommendations:[]});
        expect((await recommendations(request({force:true,dealId:ID}))).status).toBe(200);
        expect(mock.workspace).toHaveBeenCalledExactlyOnceWith(ID,ORG,ID,true);expect(provider).not.toHaveBeenCalled();
    });
    it('uses only tenant-scoped proposal context and preserves the manual-review receipt',async()=>{
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES',allFeatures);
        mock.rpc.mockResolvedValueOnce({data:{success:true,id:ID,count:1,products:[{name:'QA',quantity:1,optional:false}]},error:null});
        provider.mockResolvedValueOnce(response({summary:'QA',objectives:[]}));
        const res=await proposal(request({dealId:ID}));expect(res.status).toBe(200);expect((await res.json()).requiresReview).toBe(true);
        expect(mock.rpc).toHaveBeenCalledExactlyOnceWith('crm_proposal_ai_context',{p_org:ORG,p_actor:ID,p_deal:ID});expect(provider).toHaveBeenCalledTimes(1);
    });
    it('lists models without a generation model and attributes oversized upstream replies to the provider',async()=>{
        vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES',allFeatures);vi.stubEnv('CRM_GEMINI_MODEL','');
        provider.mockResolvedValueOnce(Response.json({models:[{name:'models/qa',supportedGenerationMethods:['generateContent']}]}));
        const res=await models(request({}));expect(res.status).toBe(200);expect((await res.json()).total).toBe(1);
        vi.stubEnv('CRM_GEMINI_MODEL','gemini-test-configured');provider.mockResolvedValueOnce(new Response('x'.repeat(100001)));
        expect((await company(request({text:'QA'}))).status).toBe(500);expect(provider).toHaveBeenCalledTimes(2);
    });
    it('never commits incomplete opportunity analysis and preserves the legacy opt-in',async()=>{
        vi.stubEnv('CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS','true');
        mock.rpc.mockResolvedValueOnce({data:{id:ID,snapshot:{value:1},token:'snapshot'},error:null});
        provider.mockResolvedValueOnce(response({},'MAX_TOKENS'));
        expect((await analyze(request({dealId:ID}))).status).toBe(500);expect(mock.rpc).toHaveBeenCalledTimes(1);expect(provider).toHaveBeenCalledTimes(1);
        mock.rpc.mockReset();provider.mockReset();
        const diagnosis={status:'healthy',healthScore:80,trend:'stable',riskFactors:[],insights:[],recommendations:[],nextSteps:[]};
        mock.rpc.mockResolvedValueOnce({data:{id:ID,snapshot:{value:1},token:'snapshot'},error:null}).mockResolvedValueOnce({data:{success:true,id:ID},error:null});
        provider.mockResolvedValueOnce(response(diagnosis));
        const res=await analyze(request({dealId:ID}));expect(res.status).toBe(200);expect(await res.json()).toEqual(diagnosis);
        expect(mock.rpc).toHaveBeenNthCalledWith(2,'crm_commit_deal_analysis',{p_org:ORG,p_actor:ID,p_deal:ID,p_token:'snapshot',p_result:diagnosis});
    });
});
