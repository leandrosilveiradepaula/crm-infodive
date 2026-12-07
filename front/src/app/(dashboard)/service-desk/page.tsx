import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';
import { getServiceDeskWorkspace } from '@crm/back/api/service-desk';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { ServiceDeskClient } from './service-desk-client';

export const dynamic = 'force-dynamic';

export default async function ServiceDeskPage() {
  let workspace: Awaited<ReturnType<typeof getServiceDeskWorkspace>> | null = null;
  try {
    workspace = await runWithNextContext(() => getServiceDeskWorkspace());
  } catch {
    workspace = null;
  }
  if (!workspace) {
    return <WorkspaceFrame>
      <PageHeader title="Service Desk" />
      <UnavailableWorkspaceState description="Módulo indisponível ou acesso não autorizado. Nenhum banco alternativo será utilizado." />
    </WorkspaceFrame>;
  }
  return <ServiceDeskClient tickets={workspace.tickets} accounts={workspace.accounts}/>;
}
