import { getDashboardWorkspace } from '@crm/back/api/dashboard';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { DashboardWorkspaceView } from './client-page';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ quarter?: string | string[] }> }) {
    const { quarter } = await searchParams;
    const selectedQuarter = (Array.isArray(quarter) ? quarter[0] : quarter) ?? '';
    const quarters = selectedQuarter ? [selectedQuarter] : [];
    let workspace: Awaited<ReturnType<typeof getDashboardWorkspace>>;
    try {
        workspace = await runWithNextContext(() => getDashboardWorkspace({ quarters }));
    } catch {
        return <div className="space-y-6"><PageHeader title="Painel" /><UnavailableWorkspaceState
            description="Não foi possível carregar os indicadores. Recarregue a página ou abra o painel sem filtro." /></div>;
    }
    return <DashboardWorkspaceView workspace={workspace} selectedQuarter={selectedQuarter} />;
}
