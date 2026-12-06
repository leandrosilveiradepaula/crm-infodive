import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';
import { getServiceDeskWorkspace } from './actions';
import { ServiceDeskClient } from './service-desk-client';

export const dynamic = 'force-dynamic';

export default async function ServiceDeskPage() {
  try {
    const {tickets,accounts}=await getServiceDeskWorkspace();
    return <ServiceDeskClient tickets={tickets} accounts={accounts}/>;
  } catch {
    return <WorkspaceFrame>
      <PageHeader title="Service Desk" />
      <UnavailableWorkspaceState description="Módulo indisponível ou acesso não autorizado. Nenhum banco alternativo será utilizado." />
    </WorkspaceFrame>;
  }
}
