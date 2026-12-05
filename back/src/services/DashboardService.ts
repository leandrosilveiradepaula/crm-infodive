import type { DashboardRecentDeal } from '../contracts/deal';
import {createAdminClient} from '../lib/supabase/admin';
import {calculateDashboardMetrics,type ReportingDeal} from '../contracts/analytics';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
const optionalDate=(v:unknown)=>v==null||(typeof v==='string'&&Number.isFinite(Date.parse(v)));
function validDeal(raw: unknown, organizationId: string){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
    const d=raw as Record<string,unknown>;
    return typeof d.id==='string'&&uuid.test(d.id)&&d.organization_id===organizationId&&typeof d.title==='string'&&typeof d.company==='string'&&
        typeof d.owner==='string'&&typeof d.stage==='string'&&d.stage.length>0&&
        (d.owner_id==null||(typeof d.owner_id==='string'&&uuid.test(d.owner_id)))&&(d.account_id==null||(typeof d.account_id==='string'&&uuid.test(d.account_id)))&&
        finite(d.value)&&finite(d.probability)&&(d.probability as number)>=0&&(d.probability as number)<=100&&
        (d.days_in_stage==null||finite(d.days_in_stage))&&
        [d.created_at,d.won_at,d.lost_at,d.expected_close_date].every(optionalDate)&&
        Array.isArray(d.deal_products)&&d.deal_products.every((item:unknown)=>{
            if(!item||typeof item!=='object'||Array.isArray(item))return false;
            const p=item as Record<string,unknown>;
            return typeof p.id==='string'&&uuid.test(p.id)&&
                (p.product_id==null||(typeof p.product_id==='string'&&uuid.test(p.product_id)))&&typeof p.name==='string'&&
                (p.quantity===null||finite(p.quantity))&&(p.unit_price===null||finite(p.unit_price));
        });
}
export class DashboardService {
    static async getReportingDeals(userId:string,organizationId:string,products=false):Promise<ReportingDeal[]>{
        const {data,error}=await createAdminClient().rpc('crm_reporting_snapshot',{
            p_org:organizationId,p_actor:userId,p_products:products
        });
        if(error||data?.success!==true||data.organization_id!==organizationId||data.actor_id!==userId||
            (data.scope!=='tenant'&&data.scope!=='own')||data.includes_products!==products||!Array.isArray(data.deals)||
            typeof data.count!=='number'||data.count!==data.deals.length||data.count>5000||
            typeof data.product_count!=='number'||!Number.isSafeInteger(data.product_count)||data.product_count<0||
            data.product_count>50000||data.deals.some((d:unknown)=>!validDeal(d,organizationId)||(data.scope==='own'&&(d as Record<string,unknown>).owner_id!==userId)))
            throw Error('Não foi possível confirmar os dados dos indicadores comerciais.');
        const deals=data.deals as ReportingDeal[];
        const count=deals.reduce((s,d)=>s+d.deal_products.length,0);
        const ids=deals.flatMap(d=>d.deal_products.map(p=>p.id));
        if(new Set(deals.map(d=>d.id)).size!==deals.length||new Set(ids).size!==ids.length||count!==data.product_count||(!products&&count!==0))
            throw Error('Consulta de indicadores incompleta ou inconsistente.');
        return deals;
    }
    private static recent(deals:ReportingDeal[]): DashboardRecentDeal[] {
        return deals.slice(0,5).map(d=>({id:d.id,name:d.title,value:d.value,stage:d.stage,owner_name:d.owner,account_name:d.company}));
    }
    static async getWorkspace(userId:string,organizationId:string){
        const deals=await this.getReportingDeals(userId,organizationId);
        return {deals,metrics:calculateDashboardMetrics(deals),recentDeals:this.recent(deals)};
    }
    static async getDashboardMetrics(userId:string,organizationId:string){
        return (await this.getWorkspace(userId,organizationId)).metrics;
    }
    static async getRecentDeals(userId:string,organizationId:string){
        return this.recent(await this.getReportingDeals(userId,organizationId));
    }
    static async searchGlobal(userId:string,organizationId:string,query:string){
        const term=typeof query==='string'?query.trim():'';
        if(term.length<2||term.length>100)return {deals:[],customers:[]};
        const supabase=createAdminClient();
        const {data:actor,error}=await supabase.from('profiles').select('role,status,organization_id').eq('id',userId).eq('organization_id',organizationId).maybeSingle();
        if(error||!actor||actor.organization_id!==organizationId||actor.status!=='active'||!['admin','manager','vendedor','support'].includes(actor.role))throw Error('Consulta não autorizada.');
        const pattern='%'+term.replace(/[\\%_]/g,'\\$&')+'%';
        function dealQuery(column:'title'|'company'){
            let q=supabase.from('deals').select('id,title,company,stage,value,owner_id,organization_id')
                .eq('organization_id',organizationId).ilike(column,pattern);
            if(!['admin','manager'].includes(actor!.role))q=q.eq('owner_id',userId);
            return q.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(5);
        }
        const [titles,companies,accounts]=await Promise.all([dealQuery('title'),dealQuery('company'),
            supabase.from('accounts').select('id,name,segment,status,organization_id').eq('organization_id',organizationId)
                .ilike('name',pattern).order('name').order('id').limit(5)]);
        if(titles.error||companies.error||accounts.error||!Array.isArray(titles.data)||!Array.isArray(companies.data)||!Array.isArray(accounts.data))
            throw Error('Pesquisa indisponível.');
        const deals=[...new Map([...titles.data,...companies.data].map(d=>[d.id,d])).values()].slice(0,5);
        if(deals.some(d=>d.organization_id!==organizationId||(!['admin','manager'].includes(actor.role)&&d.owner_id!==userId))||
            accounts.data.some(a=>a.organization_id!==organizationId))throw Error('Pesquisa inconsistente.');
        return {deals:deals.map(({id,title,company,stage,value})=>({id,title,company,stage,value})),
            customers:accounts.data.map(({id,name,segment,status})=>({id,name,segment,status}))};
    }
}
