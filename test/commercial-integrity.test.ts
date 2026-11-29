import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseInvoiceXml, parseInvoicePdfText, validInvoiceDate } from '../src/lib/invoice-extraction';
import { validateGoalMutation, validateCampaignMutation, validateDistributionWeights } from '../src/lib/goal-mutation-validation';
import { checkAutomations } from '../src/lib/automations';
import { roleAllowsPermission } from '../src/lib/permission-matrix';

const mock = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mock.createAdminClient }));
vi.mock('@/lib/string-utils', async () => await import('../src/lib/string-utils'));
vi.mock('@/utils/analytics', async () => await import('../src/utils/analytics'));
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
const source = {id:'lead',organization_id:ORG,company:'ACME',contact_name:'Contato',status:'Novo',value:750,interest:'Produto',email:'test@example.invalid',phone:'51999999999'};
const conversion = {cnpj:'12345678000199'};
const deal = {id:'deal',owner_id:USER,organization_id:ORG,billing_type:'direct',deal_products:[{organization_id:ORG,name:'Produto',sku:'SKU',quantity:2,unit_price:10,distributor_id:null}]};
const actor = {role:'vendedor',status:'active'};

beforeEach(() => vi.resetAllMocks());

describe('commercial write failure and retry boundaries', () => {
    it('converts only after dependent writes and uses stored value instead of payload or default', async () => {
        const {log,pending} = script([ok('leads',source),ok('accounts',[]),ok('accounts',{id:'account'}),ok('account_contacts'),ok('deals'),ok('leads',{id:'lead'})]);
        expect(await LeadService.convertLeadToDeal(USER,ORG,'lead',{...conversion,value:99999})).toEqual({success:true});
        expect(pending).toHaveLength(0);
        const writes = log.filter(c=>['insert','update'].includes(c.method));
        expect(writes.map(c=>c.table)).toEqual(['accounts','account_contacts','deals','leads']);
        expect(writes[2].args[0][0]).toMatchObject({value:750,stage:'qualification',organization_id:ORG,owner_id:USER});
        expect(writes[3].args[0].status).toBe('Convertido');
    });
    it('does not mark converted when contact insertion fails', async () => {
        const {log,pending}=script([ok('leads',source),ok('accounts',[]),ok('accounts',{id:'account'}),failure('account_contacts')]);
        await expect(LeadService.convertLeadToDeal(USER,ORG,'lead',conversion)).rejects.toThrow();
        expect(pending).toHaveLength(0);
        expect(log.some(c=>c.table==='leads'&&c.method==='update')).toBe(false);
    });
    it('rejects missing, already converted and existing-account retries before any writes', async () => {
        for (const calls of [[ok('leads',null)],[ok('leads',{...source,status:'Convertido'})],[ok('leads',source),ok('accounts',[{id:'existing'}])]]) {
            const {log,pending}=script(calls);
            await expect(LeadService.convertLeadToDeal(USER,ORG,'lead',conversion)).rejects.toThrow();
            expect(pending).toHaveLength(0);
            expect(log.some(c=>['insert','update'].includes(c.method))).toBe(false);
        }
    });
    it('returns failure for order insert or item insert errors', async () => {
        const initial=[ok('deals',deal),ok('profiles',actor),ok('sales_orders',[])];
        for (const suffix of [[failure('sales_orders')],[ok('sales_orders',{id:'order'}),failure('sales_order_items')]]) {
            const {pending}=script([...initial,...suffix]);
            await expect(SalesService.convertDealToSalesOrders(USER,ORG,'deal')).rejects.toThrow();
            expect(pending).toHaveLength(0);
        }
    });
    it('rejects existing orders, foreign owner, foreign product and invalid price', async () => {
        const scenarios=[
            [ok('deals',deal),ok('profiles',actor),ok('sales_orders',[{id:'existing'}])],
            [ok('deals',{...deal,owner_id:'other'}),ok('profiles',actor)],
            [ok('deals',{...deal,deal_products:[{...deal.deal_products[0],organization_id:'other'}]}),ok('profiles',actor),ok('sales_orders',[])],
            [ok('deals',{...deal,deal_products:[{...deal.deal_products[0],unit_price:-10}]}),ok('profiles',actor),ok('sales_orders',[])],
        ];
        for (const calls of scenarios) {
            const {log,pending}=script(calls);
            await expect(SalesService.convertDealToSalesOrders(USER,ORG,'deal')).rejects.toThrow();
            expect(pending).toHaveLength(0);
            expect(log.some(c=>c.method==='insert')).toBe(false);
        }
    });
    it('keeps the existing quantity-times-price calculation', async () => {
        const {log,pending}=script([ok('deals',deal),ok('profiles',actor),ok('sales_orders',[]),ok('sales_orders',{id:'order'}),ok('sales_order_items')]);
        expect(await SalesService.convertDealToSalesOrders(USER,ORG,'deal')).toEqual({success:true,orders:[{id:'order'}]});
        expect(pending).toHaveLength(0);
        expect(log.find(c=>c.table==='sales_orders'&&c.method==='insert')?.args[0][0]).toMatchObject({total_value:20,organization_id:ORG,billing_entity:'infodive'});
    });
    it('propagates failed database reads instead of inventing zero dashboard metrics', async () => {
        const {pending}=script([failure('deals')]);
        await expect(DashboardService.getDashboardMetrics(USER,ORG)).rejects.toThrow();
        expect(pending).toHaveLength(0);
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
