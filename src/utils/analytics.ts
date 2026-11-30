export interface AnalyticsProduct {
    id:string; product_id?:string|null; name:string; quantity:number|null; unit_price:number|null; is_optional?:boolean;
}
export interface AnalyticsDeal {
    id:string; stage:string; value:number; probability:number; owner:string; owner_id?:string|null;
    created_at:string|null; won_at?:string|null; lost_at?:string|null; expected_close_date?:string|null;
    days_in_stage?:number|null; loss_reason?:string|null; deal_products?:AnalyticsProduct[];
}
export interface ReportingDeal extends AnalyticsDeal {
    organization_id:string; title:string; company:string; account_id:string|null; billing_type:string|null;
    lead_source:string|null; segment:string|null; relationshipType:string|null; deal_products:AnalyticsProduct[];
}
export interface DealMetrics {
    totalValue:number; weightedValue:number; pipelineValue:number; count:number;
    avgDealSize:number; conversionRate:number; avgCycleTime:number;
}
export interface SalesPerformance {
    sellerId:string; seller:string; dealsWon:number; dealsLost:number; totalRevenue:number;
    conversionRate:number; avgDealSize:number; avgCycleTime:number;
}
export interface ConversionFunnelData {stage:string;stageCode:string;count:number;value:number;}
export interface ProductMetrics {productId:string;productName:string;quantitySold:number;revenue:number;avgPrice:number;}
export interface DashboardMetrics {
    totalPipeline:number;weightedForecast:number;wonThisMonth:number;winRate:number;avgDealSize:number;
    stagnantDeals:number;totalDeals:number;wonDeals:number;lostDeals:number;healthScore:number;
    dealsByStage:{stage:string;count:number;value:number}[];
    dealsByOwner:{owner:string;count:number;value:number;won:number}[];
    monthlyRevenue:{name:string;revenue:number;deals:number}[];
}
const stageLabels:Record<string,string>={qualification:'Qualificação',proposal:'Proposta',negotiation:'Negociação',won:'Fechado ganho',lost:'Fechado perdido'};
export const stageLabel=(stage:string)=>stageLabels[stage]||stage;
export const ownerKey=(d:AnalyticsDeal)=>d.owner_id||'unassigned';
const isOpen=(d:AnalyticsDeal)=>d.stage!=='won'&&d.stage!=='lost';
const weighted=(d:AnalyticsDeal)=>d.value*d.probability/100;
const sumValue=(rows:AnalyticsDeal[])=>rows.reduce((sum,d)=>sum+d.value,0);
const calendar=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
// Date-only PostgreSQL dates are civil dates; timestamps use the CRM's
// operating timezone, not the browser/runner timezone.
export function businessDay(value:string|null|undefined):string|null{
    if(!value)return null;
    if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
        const parsed=new Date(value+'T00:00:00Z');
        return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value?value:null;
    }
    const date=new Date(value);
    if(!Number.isFinite(date.getTime()))return null;
    const parts=calendar.formatToParts(date);
    return ['year','month','day'].map(type=>parts.find(p=>p.type===type)?.value).join('-');
}
export function reportingDate(d:AnalyticsDeal):string|null{
    return businessDay(d.stage==='won'?d.won_at:d.stage==='lost'?d.lost_at:d.expected_close_date);
}
export function reportingQuarter(d:AnalyticsDeal):string|null{
    const date=reportingDate(d);
    return date?date.slice(0,4)+'-Q'+Math.ceil(Number(date.slice(5,7))/3):null;
}
export function reportingMonthKeys(count:number,offset=0,now=new Date()):string[]{
    if(!Number.isInteger(count)||count<1||count>60)throw Error('Período de análise inválido.');
    const day=businessDay(now.toISOString())!;
    const year=Number(day.slice(0,4)),month=Number(day.slice(5,7))-1;
    return Array.from({length:count},(_,i)=>new Date(Date.UTC(year,month+offset+i,1)).toISOString().slice(0,7));
}
const monthNames=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
export const monthLabel=(key:string)=>monthNames[Number(key.slice(5,7))-1]+'/'+key.slice(0,4);
export const calculateDealMetrics=(deals:AnalyticsDeal[]):DealMetrics=>{
    const open=deals.filter(isOpen), won=deals.filter(d=>d.stage==='won'), lost=deals.filter(d=>d.stage==='lost');
    const totalValue=sumValue(won);
    const cycleDays=won.flatMap(d=>{
        if(!d.created_at||!d.won_at)return [];
        const duration=(Date.parse(d.won_at)-Date.parse(d.created_at))/86400000;
        return Number.isFinite(duration)&&duration>=0?[duration]:[];
    });
    return {totalValue,weightedValue:open.reduce((s,d)=>s+weighted(d),0),pipelineValue:sumValue(open),
        count:won.length,avgDealSize:won.length?totalValue/won.length:0,
        conversionRate:won.length+lost.length?100*won.length/(won.length+lost.length):0,
        avgCycleTime:cycleDays.length?cycleDays.reduce((s,n)=>s+n,0)/cycleDays.length:0};
};
// Current stage distribution only. No inference that a later-stage deal
// visited every earlier stage, and no invented historical transition rates.
export const calculateConversionFunnel=(deals:AnalyticsDeal[]):ConversionFunnelData[]=>{
    const stages=[...new Set([...Object.keys(stageLabels),...deals.map(d=>d.stage)])];
    return stages.map(stage=>{const rows=deals.filter(d=>d.stage===stage);
        return {stage:stageLabel(stage),stageCode:stage,count:rows.length,value:sumValue(rows)};});
};
export const calculateLossReasonMetrics=(deals:AnalyticsDeal[])=>{
    const reasons=new Map<string,number>();
    for(const d of deals.filter(d=>d.stage==='lost')){
        const reason=d.loss_reason?.trim()||'Não especificado';
        reasons.set(reason,(reasons.get(reason)||0)+1);
    }
    return [...reasons].map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name));
};
export const calculateSalesPerformance=(deals:AnalyticsDeal[]):SalesPerformance[]=>{
    const groups=new Map<string,AnalyticsDeal[]>();
    for(const d of deals){const key=ownerKey(d);groups.set(key,[...(groups.get(key)||[]),d]);}
    return [...groups].map(([sellerId,rows])=>{
        const metrics=calculateDealMetrics(rows);
        return {sellerId,seller:rows[0].owner,dealsWon:metrics.count,dealsLost:rows.filter(d=>d.stage==='lost').length,
            totalRevenue:metrics.totalValue,conversionRate:metrics.conversionRate,avgDealSize:metrics.avgDealSize,avgCycleTime:metrics.avgCycleTime};
    }).sort((a,b)=>b.totalRevenue-a.totalRevenue||a.sellerId.localeCompare(b.sellerId));
};
export function incompleteWonProductCount(deals:AnalyticsDeal[]):number{
    return deals.filter(d=>d.stage==='won').flatMap(d=>d.deal_products||[]).filter(p=>
        !p.is_optional&&(p.quantity==null||p.unit_price==null||!Number.isFinite(p.quantity)||
            !Number.isFinite(p.unit_price)||p.quantity<=0||p.unit_price<0)).length;
}
export const calculateProductMetrics=(deals:AnalyticsDeal[]):ProductMetrics[]=>{
    if(incompleteWonProductCount(deals)>0)return [];
    const groups=new Map<string,{name:string;quantity:number;revenue:number}>();
    for(const d of deals.filter(d=>d.stage==='won'))for(const p of d.deal_products||[]){
        if(p.is_optional||p.quantity==null||p.unit_price==null)continue;
        // Catalog identity combines repeat sales; uncatalogued line identity
        // is retained rather than incorrectly equating similarly named SKUs.
        const key=p.product_id||p.id;
        const row=groups.get(key)||{name:p.name,quantity:0,revenue:0};
        row.quantity+=p.quantity;row.revenue+=p.quantity*p.unit_price;groups.set(key,row);
    }
    return [...groups].map(([productId,p])=>({productId,productName:p.name,quantitySold:p.quantity,
        revenue:p.revenue,avgPrice:p.quantity?p.revenue/p.quantity:0})).sort((a,b)=>b.revenue-a.revenue||a.productId.localeCompare(b.productId)).slice(0,5);
};
export const calculateRevenueForecast=(deals:AnalyticsDeal[],months=3,now=new Date()):number[]=>{
    const keys=reportingMonthKeys(months,0,now), totals=new Map(keys.map(key=>[key,0]));
    for(const d of deals.filter(isOpen)){
        const key=businessDay(d.expected_close_date)?.slice(0,7);
        if(key&&totals.has(key))totals.set(key,totals.get(key)!+weighted(d));
    }
    return keys.map(key=>totals.get(key)!);
};
export function calculateDashboardMetrics(deals:AnalyticsDeal[],quarters:string[]=[],now=new Date()):DashboardMetrics{
    const metrics=calculateDealMetrics(deals);
    const active=deals.filter(isOpen),won=deals.filter(d=>d.stage==='won'),lost=deals.filter(d=>d.stage==='lost');
    const currentMonth=reportingMonthKeys(1,0,now)[0];
    const stageGroups=calculateConversionFunnel(active).filter(s=>s.count>0);
    const stagnantDeals=active.filter(d=>typeof d.days_in_stage==='number'&&d.days_in_stage>14).length;
    // Existing documented heuristic, not an AI score or measured probability.
    const healthScore=deals.length?Number((Math.min(metrics.conversionRate/30*10,10)*0.4+
        Math.max(10-metrics.avgCycleTime/10,0)*0.3+
        Math.max(10-stagnantDeals/(active.length||1)*20,0)*0.3).toFixed(1)):0;
    const months=quarters.length?[...new Set(quarters.filter(q=>/^\d{4}-Q[1-4]$/.test(q)).flatMap(q=>
        Array.from({length:3},(_,i)=>q.slice(0,4)+'-'+String((Number(q.slice(-1))-1)*3+i+1).padStart(2,'0'))))].sort():
        reportingMonthKeys(6,-5,now);
    const monthlyRevenue=months.map(key=>{const rows=won.filter(d=>businessDay(d.won_at)?.slice(0,7)===key);
        return {name:monthLabel(key),revenue:sumValue(rows),deals:rows.length};});
    return {totalPipeline:metrics.pipelineValue,weightedForecast:metrics.weightedValue,
        wonThisMonth:sumValue(won.filter(d=>businessDay(d.won_at)?.slice(0,7)===currentMonth)),
        winRate:metrics.conversionRate,avgDealSize:metrics.avgDealSize,stagnantDeals,totalDeals:deals.length,
        wonDeals:won.length,lostDeals:lost.length,healthScore,
        dealsByStage:stageGroups.map(s=>({stage:s.stageCode,count:s.count,value:s.value})),
        dealsByOwner:calculateSalesPerformance(deals).map(p=>({owner:p.seller,count:p.dealsWon+p.dealsLost,value:p.totalRevenue,won:p.dealsWon})),
        monthlyRevenue};
}
// Quote every field; neutralize spreadsheet formulas in untrusted text.
export const reportCsvCell=(value:unknown)=>{
    let text=String(value??'');
    if(typeof value==='string'&&(/^[\s]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text)))text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
};

export const formatCurrency = (value: number): string => {
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(value);
};

export const formatCompact = (value: number): string => {
    return new Intl.NumberFormat('pt-BR', {
        notation: 'compact',
        style: 'currency',
        currency: 'BRL',
        minimumFractionDigits: 0,
        maximumFractionDigits: 1
    }).format(value);
};

export const formatPercentage = (value: number): string => {
    if (isNaN(value)) return '0.0%';
    return `${value.toFixed(1)}%`;
};

export const calculateGrowthRate = (current: number, previous: number): number => {
    if (previous === 0) return 0;
    return ((current - previous) / previous) * 100;
};
