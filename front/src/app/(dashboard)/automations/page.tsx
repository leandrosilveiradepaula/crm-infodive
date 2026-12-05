import { Suspense } from 'react';
import { getAutomationWorkspace } from '@crm/back/api/automations';
import { runWithNextContext } from '@/lib/next-request-adapter';
import AutomationsClientPage from './client-page';
import { LoadingSpinner } from '@/components/ui/loading-spinner';

export default async function AutomationsPage() {
    let workspace: Awaited<ReturnType<typeof getAutomationWorkspace>> | null = null;
    try {
        workspace = await runWithNextContext(() => getAutomationWorkspace());
    } catch {
        workspace = null;
    }

    if (!workspace) {
        return (
            <AutomationsClientPage
                initialAutomations={[]}
                canManage={false}
                initialError="Não foi possível consultar os fluxos. Verifique o acesso e tente novamente."
            />
        );
    }

    return (
        <div className="pb-20">
            <Suspense fallback={<div className="flex h-screen items-center justify-center"><LoadingSpinner /></div>}>
                <AutomationsClientPage initialAutomations={workspace.automations} canManage={workspace.canManage} />
            </Suspense>
        </div>
    );
}
