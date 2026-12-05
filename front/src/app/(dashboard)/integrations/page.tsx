import {getIntegrations,getApiKeys,getWebhooks} from '@crm/back/api/integrations';
import {runWithNextContext} from '@/lib/next-request-adapter';
import IntegrationsClientPage from './client-page';
import {UnavailableWorkspaceState} from '@/components/layout/UnavailableWorkspaceState';
export default async function IntegrationsPage(){
    try{
        const [integrations,keys,webhooks]=await runWithNextContext(()=>Promise.all([getIntegrations(),getApiKeys(),getWebhooks()]));
        return <IntegrationsClientPage initialIntegrations={integrations} initialKeys={keys} initialWebhooks={webhooks}/>;
    }catch{
        return <UnavailableWorkspaceState description="Não autorizado ou registros de integração indisponíveis. Nenhuma conexão foi presumida."/>;
    }
}
