import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseInvoiceXml, parseInvoicePdfText, validInvoiceDate } from '../src/lib/invoice-extraction';
import { validateGoalMutation, validateCampaignMutation, validateDistributionWeights } from '../src/lib/goal-mutation-validation';
import { checkAutomations } from '../src/lib/automations';
import { roleAllowsPermission } from '../src/lib/permission-matrix';
import { frozenCommissionValue } from '../src/utils/commissionCalculator';

const mock = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mock.createAdminClient }));
vi.mock('@/lib/string-utils', async () => await import('../src/lib/string-utils'));
vi.mock('@/utils/analytics', async () => await import('../src/utils/analytics'));
vi.mock('@/lib/commercial-rpc-errors', async () => await import('../src/lib/commercial-rpc-errors'));
import { LeadService } from '../src/services/LeadService';
import { SalesService } from '../src/services/SalesService';
import { DashboardService } from '../src/services/DashboardService';

const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = '11111111-1111-4111-8111-111111111111';
type Result = { data?: unknown; error: unknown };
type Call = { table: string; result: Result };
function script(calls: Call[]) {
    const pending = [...calls];
    const log: { table: string; method: string; args: any[] }[] = [];
    const from = vi.fn((table: string) => {
        const call = pending.shift();
        if (!call || table !== call.table) throw new Error('Unexpected table: ' + table);
        const q: any = {};
        for (const method of ['select','eq','in','limit','insert','update','is','delete','order','neq']) {
            q[method] = (...args: any[]) => { log.push({table, method, args}); return q; };
        }
        q.single = async () => call.result;
        q.maybeSingle = async () => call.result;
        q.then = (resolve: any, reject: any) => Promise.resolve(call.result).then(resolve,reject);
        return q;
    });
    mock.createAdminClient.mockReturnValue({from});
    return { from, log, pending };
}
const ok = (table: string, data: unknown = null): Call => ({table, result:{data, error:null}});
const failure = (table: string): Call => ({table,result:{data:null,error:{message:'synthetic failure'}}});
const conversion = {cnpj:'12345678000199'};
beforeEach(() => vi.resetAllMocks());
describe('commercial transaction RPC boundaries', () => {
    it('sends one conversion RPC with only normalized address details, never caller-controlled value or identity', async () => {
        const rpc = vi.fn().mockResolvedValue({data:{success:true,account_id:'account',contact_id:'contact',deal_id:'deal',replayed:false},error:null});
        const from = vi.fn();
        mock.createAdminClient.mockReturnValue({rpc,from});
        await expect(LeadService.convertLeadToDeal(USER,ORG,'lead',{...conversion,value:99999,organization_id:'other'} as any)).resolves.toMatchObject({success:true});
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(rpc).toHaveBeenCalledWith('crm_convert_lead_atomic',expect.objectContaining({p_org:ORG,p_actor:USER,p_lead:'lead',p_details:expect.objectContaining({cnpj:'12.345.678/0001-99'})}));
        expect(rpc.mock.calls[0][1].p_details).not.toHaveProperty('value');
        expect(rpc.mock.calls[0][1].p_details).not.toHaveProperty('organization_id');
        expect(from).not.toHaveBeenCalled();
    });
    it.each([{data:null,error:{message:'CRM_LEAD_ACCOUNT_EXISTS'}},{data:{success:true},error:null},{data:null,error:{message:'database unavailable'}}])('rejects a failed or incomplete conversion receipt (%#)',async response=>{
        const rpc=vi.fn().mockResolvedValue(response);
        const from=vi.fn();
        mock.createAdminClient.mockReturnValue({rpc,from});
        await expect(LeadService.convertLeadToDeal(USER,ORG,'lead',conversion)).rejects.toThrow();
        expect(from).not.toHaveBeenCalled();
    });
    it('uses a single closure RPC including the selected evidence, accepts a durable replay',async()=>{
        const rpc=vi.fn().mockResolvedValue({data:{success:true,orders:[{id:'order'}],won_at:'2026-11-29T12:00:00Z',replayed:true},error:null});
        const from=vi.fn();
        mock.createAdminClient.mockReturnValue({rpc,from});
        await expect(SalesService.convertDealToSalesOrders(USER,ORG,'deal','evidence')).resolves.toMatchObject({success:true,replayed:true});
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(rpc).toHaveBeenCalledWith('crm_close_deal_atomic',{p_org:ORG,p_actor:USER,p_deal:'deal',p_evidence:'evidence'});
        expect(from).not.toHaveBeenCalled();
    });
    it.each([{data:null,error:{message:'CRM_DEAL_DENIED'}},{data:{success:true,orders:[]},error:null},{data:{success:true,orders:[{id:'order'}]},error:null}])('rejects a failed or incomplete closure receipt (%#)',async response=>{
        const rpc=vi.fn().mockResolvedValue(response);
        const from=vi.fn();
        mock.createAdminClient.mockReturnValue({rpc,from});
        await expect(SalesService.convertDealToSalesOrders(USER,ORG,'deal','evidence')).rejects.toThrow();
        expect(from).not.toHaveBeenCalled();
    });
    it('passes a stable manual request id through the atomic RPC',async()=>{
        const rpc=vi.fn().mockResolvedValue({data:{id:'order'},error:null});
        mock.createAdminClient.mockReturnValue({rpc});
        const order={deal_id:'deal',total_value:20};
        const items=[{product_name:'Product',quantity:2,unit_price:10}];
        await SalesService.createSalesOrder(ORG,order,items,USER,'request');
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(rpc).toHaveBeenCalledWith('crm_create_order_atomic',{p_org:ORG,p_actor:USER,p_request:'request',p_order:order,p_items:items});
    });
    it('propagates failed database reads instead of inventing zero dashboard metrics', async () => {
        const rpc=vi.fn().mockResolvedValue({data:null,error:{message:'unavailable'}});
        mock.createAdminClient.mockReturnValue({rpc});
        await expect(DashboardService.getDashboardMetrics(USER,ORG)).rejects.toThrow();
        expect(rpc).toHaveBeenCalledWith('crm_reporting_snapshot',{p_org:ORG,p_actor:USER,p_products:false});
    });
});

const xml='<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe><ide><nNF>123</nNF><dhEmi>2026-11-29T09:10:00-03:00</dhEmi></ide><emit><xNome>Empresa &amp; Cia</xNome></emit><total><ICMSTot><vNF>1234.56</vNF></ICMSTot></total></infNFe></NFe></nfeProc>';
function accessKey() {
    const body='35'+'2611'+'12345678000199'+'55'+'001'+'000000123'+'1'+'00000000';
    let sum=0,weight=2;
    for(let i=body.length-1;i>=0;i--){sum+=Number(body[i])*weight;weight=weight===9?2:weight+1;}
    const r=sum%11;
    return body+String(r<2?0:11-r);
}
const danfe='DANFE\nCHAVE DE ACESSO '+accessKey()+'\nDATA DE EMISSÃO 29/11/2026\nVALOR TOTAL DA NOTA 1.234,56';
describe('fiscal evidence extraction',()=>{
    it('extracts the actual XML fields and supports escaped issuer text',()=>{
        expect(parseInvoiceXml(xml)).toEqual({number:'123',date:'29/11/2026',total:1234.56,issuer:'Empresa & Cia',boletos:[]});
    });
    it.each([
        xml.replace('<nNF>123</nNF>',''),xml.replace('2026-11-29','2026-02-30'),
        xml.replace('<vNF>1234.56</vNF>','<vNF>1234.56</vNF><vNF>1</vNF>'),
        '<!DOCTYPE nfeProc [<!ENTITY a "test">]>'+xml,
        xml.slice(0,-12),xml.replace('1234.56','NaN'),
    ])('rejects incomplete, malformed or ambiguous XML (%#)',bad=>expect(()=>parseInvoiceXml(bad)).toThrow());
    it('accepts a genuine zero fiscal total without substituting another value',()=>expect(parseInvoiceXml(xml.replace('1234.56','0.00')).total).toBe(0));
    it('requires a valid access key, actual date and total from DANFE',()=>{
        expect(parseInvoicePdfText(danfe)).toMatchObject({number:'123',date:'29/11/2026',total:1234.56});
        expect(()=>parseInvoicePdfText(danfe.replace('DATA DE EMISSÃO','DATA DE SAÍDA'))).toThrow();
        expect(()=>parseInvoicePdfText(danfe.replace('VALOR TOTAL DA NOTA','VALOR DOS PRODUTOS'))).toThrow();
        expect(()=>parseInvoicePdfText(danfe.replace(accessKey(),accessKey().slice(0,-1)+((Number(accessKey().slice(-1))+1)%10)))).toThrow();
        expect(()=>parseInvoicePdfText(danfe+'\nPAGÁVEL EM QUALQUER BANCO ATÉ VENCIMENTO\nincomplete')).toThrow();
    });
    it('rejects an impossible calendar day',()=>expect(()=>validInvoiceDate('31/02/2026')).toThrow());
});
describe('management payload and automation truthfulness',()=>{
    it.each([{role:'admin'},{organization_id:ORG},{monthly_goal:-1},{yearly_goal:Infinity},{quarterly_goals:{q1:1}},{commission_rules:{hardware:{base:101,new:0}}}])('rejects unsafe profile mutation (%#)',payload=>expect(validateGoalMutation(payload)).toBeNull());
    it('accepts explicit complete goal fields and refuses hostile campaign fields',()=>{
        expect(validateGoalMutation({quarterly_goals:{q1:1,q2:2,q3:3,q4:4}})).not.toBeNull();
        expect(validateCampaignMutation({name:'Campaign',organization_id:ORG})).toBeNull();
        expect(validateCampaignMutation({commission_percent:101})).toBeNull();
    });
    it('requires an authorized management role for goals',()=>{
        expect(roleAllowsPermission('admin','goals:manage')).toBe(true);
        expect(roleAllowsPermission('manager','goals:manage')).toBe(true);
        expect(roleAllowsPermission('vendedor','goals:manage')).toBe(false);
        expect(roleAllowsPermission('support','goals:manage')).toBe(false);
        expect(roleAllowsPermission('unknown','goals:manage')).toBe(false);
    });
    it('validates exact recipient set and distribution total',()=>{
        expect(validateDistributionWeights([{user_id:'a',weight:40},{user_id:'b',weight:60}],['a','b'])).toBe(true);
        expect(validateDistributionWeights([{user_id:'a',weight:40},{user_id:'a',weight:60}],['a','b'])).toBe(false);
        expect(validateDistributionWeights([{user_id:'a',weight:90},{user_id:'b',weight:60}],['a','b'])).toBe(false);
        expect(validateDistributionWeights([{user_id:'a',weight:-10},{user_id:'b',weight:110}],['a','b'])).toBe(false);
    });
    it('does not report the legacy automation stub as an execution',async()=>{
        expect(await checkAutomations({ event: 'test' })).toBe(false);
    });
});


describe('frozen commission evidence', () => {
    it.each([0, '0', '0.00', 12.34, '12.34'])('preserves a recorded finite amount (%s)', value => {
        expect(frozenCommissionValue(value)).toBe(Number(value));
    });
    it.each([null, undefined, '', ' ', 'invalid', Infinity, NaN, false])('does not invent a missing historical amount (%s)', value => {
        expect(frozenCommissionValue(value)).toBeNull();
    });
});


import { validateReconciliationResponse } from '../src/lib/reconciliation-validation';
describe('financial reconciliation suggestions', () => {
    const match = { installment_id:'id1', statement_entry:'Entrada 100,00',confidence:0.95,reason:'Mesmo valor' };
    it('accepts only scoped suggestions citing an existing statement line', () => expect(validateReconciliationResponse({ matches:[match] },['id1'],'Entrada 100,00')).toEqual({matches:[match]}));
    it.each([{...match,installment_id:'foreign'},{...match,confidence:1.1},{...match,confidence:'0.99'},{...match,statement_entry:'Invented'}])('rejects invalid suggestions', m=>expect(validateReconciliationResponse({matches:[m]},['id1'],'Entrada 100,00')).toBeNull());
    it('rejects duplicate statement entries',()=>expect(validateReconciliationResponse({matches:[match,{...match,installment_id:'id2'}]},['id1','id2'],'Entrada 100,00')).toBeNull());
});
