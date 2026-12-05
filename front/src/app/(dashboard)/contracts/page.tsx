import { getContractWorkspace } from '@crm/back/api/contracts';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { ContractsClientPage } from './client-page';

export const dynamic = 'force-dynamic';

export default async function ContractsPage() {
    try {
        const workspace = await runWithNextContext(() => getContractWorkspace());
        return <ContractsClientPage initialContracts={workspace.contracts} canCreateStandalone={workspace.canCreateStandalone} />;
    } catch {
        return <ContractsClientPage initialContracts={[]} canCreateStandalone={false} initialError="Não foi possível carregar os contratos. Verifique seu acesso e tente novamente." />;
    }
}
