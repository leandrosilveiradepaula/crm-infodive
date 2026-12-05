import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';
import { getServiceDeskWorkspace } from '@crm/back/api/service-desk';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { ServiceDeskClient } from './service-desk-client';

export const dynamic = 'force-dynamic';

export default async function ServiceDeskPage() {
  try {
    const {tickets,accounts}=await runWithNextContext(()=>getServiceDeskWorkspace());
    return <ServiceDeskClient tickets={tickets} accounts={accounts}/>;
  } catch {
    return <div className="ds-workspace-stack">
      <PageHeader title="Service Desk" />
      <UnavailableWorkspaceState description="Módulo indisponível ou acesso não autorizado. Nenhum banco alternativo será utilizado." />
    </div>;
  }
}
