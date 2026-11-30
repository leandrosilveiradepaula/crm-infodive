import {describe,it,expect,vi,beforeEach} from 'vitest';
const mock=vi.hoisted(()=>({admin:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:mock.admin}));
vi.mock('@/utils/analytics',async()=>await import('../src/utils/analytics'));
import {DashboardService} from '../src/services/DashboardService';
import {calculateDealMetrics,calculateDashboardMetrics,calculateConversionFunnel,calculateProductMetrics,incompleteWonProductCount,calculateRevenueForecast,calculateSalesPerformance,reportCsvCell,reportingQuarter,businessDay,type AnalyticsDeal} from '../src/utils/analytics';
const now=new Date('2026-11-30T14:00:00Z');
const base={id:'d',owner:'QA',owner_id:'owner1',stage:'negotiation',value:1000,probability:50,created_at:'2026-01-01T12:00:00Z',expected_close_date:'2026-11-30',days_in_stage:15};
const deal=(fields:Partial<AnalyticsDeal>={}):AnalyticsDeal=>({...base,...fields});
describe('recorded commercial metrics',()=>{
    const deals=[deal(),deal({id:'d2',stage:'won',value:600,won_at:'2026-11-10T12:00:00Z'}),
        deal({id:'d3',stage:'lost',value:400,lost_at:'2026-11-20T12:00:00Z'}),
        deal({id:'d4',value:2000,probability:25,expected_close_date:'2026-12-10',days_in_stage:1}),
        deal({id:'d5',value:500,expected_close_date:'2026-10-01',days_in_stage:1})];
    it('keeps active, won and weighted amounts distinct',()=>{
        expect(calculateDealMetrics(deals)).toMatchObject({totalValue:600,pipelineValue:3500,weightedValue:1250,conversionRate:50,avgDealSize:600});
        const d=calculateDashboardMetrics(deals,[],now);
        expect(d).toMatchObject({totalPipeline:3500,wonThisMonth:600,winRate:50,stagnantDeals:1});
        expect(d.monthlyRevenue.at(-1)).toEqual({name:'Nov/2026',revenue:600,deals:1});
        expect(d.monthlyRevenue.reduce((s,p)=>s+p.revenue,0)).toBe(600);
    });
    it('projects only open opportunities by expected closing month',()=>{
        expect(calculateRevenueForecast(deals,3,now)).toEqual([500,500,0]);
        expect(calculateRevenueForecast([deal({stage:'won',won_at:'2026-11-01'})],3,now)).toEqual([0,0,0]);
    });
    it('uses actual closure dates and Sao Paulo time for quarters',()=>{
        expect(reportingQuarter(deal({stage:'won',won_at:'2026-10-01T01:00:00Z'}))).toBe('2026-Q3');
        expect(reportingQuarter(deal({stage:'won',won_at:null}))).toBeNull();
        expect(businessDay('2026-02-30')).toBeNull();
        expect(reportingQuarter(deal({expected_close_date:'2026-10-01'}))).toBe('2026-Q4');
        expect(calculateDashboardMetrics([],['2026-Q2'],now).monthlyRevenue.map(x=>x.name)).toEqual(['Abr/2026','Mai/2026','Jun/2026']);
    });
    it('counts current stages exactly, including custom stages and losses',()=>{
        const rows=calculateConversionFunnel([...deals,deal({stage:'custom'})]);
        expect(rows.reduce((s,r)=>s+r.count,0)).toBe(6);
        expect(rows.find(r=>r.stageCode==='won')?.count).toBe(1);
        expect(rows.find(r=>r.stageCode==='custom')?.count).toBe(1);
    });
    it('keeps sellers with equal names separate and combines catalog products only',()=>{
        expect(calculateSalesPerformance([deal({owner_id:'a'}),deal({owner_id:'b'})])).toHaveLength(2);
        const product={id:'line1',product_id:'catalog1',name:'QA product',quantity:2,unit_price:100};
        const rows=calculateProductMetrics([deal({stage:'won',deal_products:[product,{...product,id:'line2'},{...product,id:'optional',is_optional:true}]}),
            deal({stage:'negotiation',deal_products:[product]})]);
        expect(rows).toEqual([{productId:'catalog1',productName:'QA product',quantitySold:4,revenue:400,avgPrice:100}]);
    });
    it('does not present an incomplete won-product ranking as zero or complete',()=>{
        const rows=[deal({stage:'won',deal_products:[{id:'line',name:'Unpriced',quantity:1,unit_price:null}]})];
        expect(incompleteWonProductCount(rows)).toBe(1);
        expect(calculateProductMetrics(rows)).toEqual([]);
        expect(calculateDealMetrics(rows).totalValue).toBe(1000);
        expect(incompleteWonProductCount([deal({deal_products:rows[0].deal_products})])).toBe(0);
    });
    it('quotes CSV values and neutralizes spreadsheet formulas',()=>{
        expect(reportCsvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
        expect(reportCsvCell('nome; "teste"')).toBe('"nome; ""teste"""');
        expect(reportCsvCell(-10)).toBe('"-10"');
    });
});
const org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',actor='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222';
const row={...base,id,organization_id:org,owner_id:actor,title:'QA',company:'QA company',account_id:null,deal_products:[]};
const receipt={success:true,organization_id:org,actor_id:actor,scope:'own',includes_products:false,count:1,product_count:0,deals:[row]};
describe('report snapshot integrity',()=>{
    beforeEach(()=>vi.resetAllMocks());
    function response(data:unknown){const rpc=vi.fn().mockResolvedValue({data,error:null});mock.admin.mockReturnValue({rpc});return rpc;}
    it('uses one authoritative snapshot for dashboard cards and recent deals',async()=>{
        const rpc=response(receipt);
        const workspace=await DashboardService.getWorkspace(actor,org);
        expect(workspace.metrics.totalPipeline).toBe(1000);
        expect(workspace.recentDeals[0].id).toBe(id);
        expect(rpc).toHaveBeenCalledExactlyOnceWith('crm_reporting_snapshot',{p_org:org,p_actor:actor,p_products:false});
    });
    it('allows missing legacy item prices without inventing numbers',async()=>{
        const product={id:'33333333-3333-4333-8333-333333333333',product_id:null,name:'Legacy',quantity:1,unit_price:null};
        response({...receipt,includes_products:true,product_count:1,deals:[{...row,deal_products:[product]}]});
        expect((await DashboardService.getReportingDeals(actor,org,true))[0].deal_products[0].unit_price).toBeNull();
    });
    it.each([{...receipt,count:2},{...receipt,actor_id:'wrong'},{...receipt,deals:[{...row,owner_id:org}]},
        {...receipt,deals:[{...row,organization_id:actor}]},{...receipt,deals:[{...row,value:null}]},
        {...receipt,product_count:1},{...receipt,deals:[row,row],count:2}])('rejects an incomplete or inconsistent snapshot',async data=>{
        response(data);await expect(DashboardService.getReportingDeals(actor,org)).rejects.toThrow();
    });
});
