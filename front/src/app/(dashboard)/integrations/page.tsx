import {getIntegrations,getApiKeys,getWebhooks} from '@crm/back/api/integrations';
import {runWithNextContext} from '@/lib/next-request-adapter';
import IntegrationsClientPage from './client-page';
import {UnavailableWorkspaceState} from '@/components/layout/UnavailableWorkspaceState';
export default async function IntegrationsPage(){
    let data: [Awaited<ReturnType<typeof getIntegrations>>, Awaited<ReturnType<typeof getApiKeys>>, Awaited<ReturnType<typeof getWebhooks>>] | null = null;
    try{
        data=await runWithNextContext(()=>Promise.all([getIntegrations(),getApiKeys(),getWebhooks()]));
    }catch{
        data=null;
    }
    if(!data){
        return <UnavailableWorkspaceState description="Não autorizado ou registros de integração indisponíveis. Nenhuma conexão foi presumida."/>;
    }
    const [integrations,keys,webhooks]=data;
    return <IntegrationsClientPage initialIntegrations={integrations} initialKeys={keys} initialWebhooks={webhooks}/>;
}
