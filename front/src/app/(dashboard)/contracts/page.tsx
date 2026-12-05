import { getContractWorkspace } from '@crm/back/api/contracts';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { ContractsClientPage } from './client-page';

export const dynamic = 'force-dynamic';

export default async function ContractsPage() {
    let workspace: Awaited<ReturnType<typeof getContractWorkspace>> | null = null;
    try {
        workspace = await runWithNextContext(() => getContractWorkspace());
    } catch {
        workspace = null;
    }
    if (!workspace) {
        return <ContractsClientPage initialContracts={[]} canCreateStandalone={false} initialError="Não foi possível carregar os contratos. Verifique seu acesso e tente novamente." />;
    }
    return <ContractsClientPage initialContracts={workspace.contracts} canCreateStandalone={workspace.canCreateStandalone} />;
}
