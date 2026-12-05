import { ReportsClientPage } from './client-page';
import {getDealsForReports} from '@crm/back/api/reports';
import {runWithNextContext} from '@/lib/next-request-adapter';
import {PageHeader} from '@/components/layout/PageHeader';
import {UnavailableWorkspaceState} from '@/components/layout/UnavailableWorkspaceState';
export const metadata={title:'Relatórios | Infodive CRM'};
export default async function ReportsPage(){
    try{return <ReportsClientPage initialDeals={await runWithNextContext(()=>getDealsForReports())}/>;}
    catch{return <div className="space-y-6"><PageHeader title="Relatórios & Insights"/>
        <UnavailableWorkspaceState description="Não foi possível consultar os dados. Recarregue a página; os indicadores não foram calculados."/></div>;}
}
