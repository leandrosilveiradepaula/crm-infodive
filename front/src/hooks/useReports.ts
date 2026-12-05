import {useState,useEffect,useMemo} from 'react';
import {getDealsForReports} from '@/api-clients/reports';
import {calculateDealMetrics,calculateConversionFunnel,calculateSalesPerformance,calculateProductMetrics,incompleteWonProductCount,calculateRevenueForecast,calculateLossReasonMetrics,reportingQuarter,stageLabel,ownerKey,type ReportingDeal} from '@/utils/analytics';
export type ReportPeriod='7d'|'30d'|'90d'|'all';
export const useReports=(initialDeals?:ReportingDeal[])=>{
    const [fetchedDeals,setFetchedDeals]=useState<ReportingDeal[]>([]);
    const [fetchedLoading,setFetchedLoading]=useState(initialDeals===undefined);
    const [error,setError]=useState<string|null>(null);
    const [searchTerm,setSearchTerm]=useState('');
    const [sellerFilter,setSellerFilter]=useState('all');
    const [statusFilter,setStatusFilter]=useState('all');
    const [billingFilter,setBillingFilter]=useState('all');
    const [sourceFilter,setSourceFilter]=useState('all');
    const [selectedYear,setSelectedYear]=useState(new Date().getFullYear());
    const [selectedQuarters,setSelectedQuarters]=useState<string[]>([]);
    useEffect(()=>{
        if(initialDeals!==undefined)return;
        let live=true;
        getDealsForReports().then(data=>{if(live)setFetchedDeals(data);})
            .catch(()=>{if(live)setError('Não foi possível consultar os indicadores.');})
            .finally(()=>{if(live)setFetchedLoading(false);});
        return ()=>{live=false;};
    },[initialDeals]);
    const deals = useMemo(()=>initialDeals??fetchedDeals,[initialDeals,fetchedDeals]);
    const loading = initialDeals===undefined?fetchedLoading:false;
    const mappedDeals=useMemo(()=>deals.filter(d=>{
        const search=searchTerm.trim().toLocaleLowerCase('pt-BR');
        const terms=[d.title,d.company,d.owner,stageLabel(d.stage),d.loss_reason|| (d.stage==='lost'?'Não especificado':''),...d.deal_products.map(p=>p.name)];
        return (!search||terms.some(term=>term.toLocaleLowerCase('pt-BR').includes(search)))&&
            (sellerFilter==='all'||ownerKey(d)===sellerFilter)&&(statusFilter==='all'||d.stage===statusFilter)&&
            (billingFilter==='all'||d.billing_type===billingFilter)&&(sourceFilter==='all'||d.lead_source===sourceFilter)&&
            (!selectedQuarters.length||selectedQuarters.includes(reportingQuarter(d)||''));
    }),[deals,searchTerm,sellerFilter,statusFilter,billingFilter,sourceFilter,selectedQuarters]);
    const stats=useMemo(()=>loading||error?null:{
        dealMetrics:calculateDealMetrics(mappedDeals),funnelData:calculateConversionFunnel(mappedDeals),
        salesPerformance:calculateSalesPerformance(mappedDeals),productMetrics:calculateProductMetrics(mappedDeals),
        incompleteWonProductCount:incompleteWonProductCount(mappedDeals),
        revenueForecast:calculateRevenueForecast(mappedDeals),lossReasons:calculateLossReasonMetrics(mappedDeals)
    },[mappedDeals,loading,error]);
    const allSellers=useMemo(()=>[...new Map(deals.map(d=>[ownerKey(d),{id:ownerKey(d),name:d.owner}])).values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)),[deals]);
    const allBillingTypes=useMemo(()=>[...new Set(deals.map(d=>d.billing_type).filter((s):s is string=>!!s))].sort(),[deals]);
    const allSources=useMemo(()=>[...new Set(deals.map(d=>d.lead_source).filter((s):s is string=>!!s))].sort(),[deals]);
    const allStages=useMemo(()=>[...new Set(deals.map(d=>d.stage))].sort(),[deals]);
    return {stats,mappedDeals,searchTerm,setSearchTerm,sellerFilter,setSellerFilter,statusFilter,setStatusFilter,billingFilter,setBillingFilter,
        sourceFilter,setSourceFilter,selectedYear,setSelectedYear,selectedQuarters,setSelectedQuarters,allSellers,allBillingTypes,allSources,allStages,loading,error};
};
