import type {DashboardMetrics} from '../utils/analytics';
export type AssistantSummary={source:'crm_reporting_snapshot';pipeline:number;weighted:number;open:number;won:number;lost:number;wonThisMonth:number;winRate:number;stagnant:number;asOf:string};
export function assistantSummary(metrics:DashboardMetrics,asOf=new Date()):AssistantSummary{
    return {source:'crm_reporting_snapshot',pipeline:metrics.totalPipeline,weighted:metrics.weightedForecast,
        open:metrics.totalDeals-metrics.wonDeals-metrics.lostDeals,won:metrics.wonDeals,lost:metrics.lostDeals,
        wonThisMonth:metrics.wonThisMonth,winRate:metrics.winRate,stagnant:metrics.stagnantDeals,asOf:asOf.toISOString()};
}
export function validAssistantSummary(value:unknown):value is AssistantSummary{
    if(!value||typeof value!=='object')return false;
    const s=value as AssistantSummary;
    return s.source==='crm_reporting_snapshot'&&['pipeline','weighted','open','won','lost','wonThisMonth','winRate','stagnant'].every(key=>
        typeof s[key as keyof AssistantSummary]==='number'&&Number.isFinite(s[key as keyof AssistantSummary] as number))&&
        typeof s.asOf==='string'&&Number.isFinite(Date.parse(s.asOf));
}
