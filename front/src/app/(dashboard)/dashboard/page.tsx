import { Suspense } from 'react';
import { getDashboardWorkspace, getUpcomingTasks } from '@crm/back/api/dashboard';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { DashboardClientPage } from './client-page';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';

export default async function DashboardPage() {
    let data: [Awaited<ReturnType<typeof getDashboardWorkspace>>, Awaited<ReturnType<typeof getUpcomingTasks>>] | null = null;
    try {
        data = await runWithNextContext(() => Promise.all([getDashboardWorkspace(), getUpcomingTasks()]));
    } catch {
        data = null;
    }

    if (!data) {
        return <div className="space-y-6"><PageHeader title="Dashboard" /><UnavailableWorkspaceState description="Não foi possível carregar os indicadores. Recarregue a página; nenhum valor foi estimado." /></div>;
    }

    const [workspace, tasks] = data;

    return (
        <Suspense fallback={<div className="p-8 text-foreground">Carregando dashboard...</div>}>
            <DashboardClientPage
                initialMetrics={workspace.metrics}
                initialRecentDeals={workspace.recentDeals}
                initialTasks={tasks}
                initialDeals={workspace.deals}
            />
        </Suspense>
    );
}
