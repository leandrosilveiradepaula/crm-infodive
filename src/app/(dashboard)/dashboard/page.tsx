import { Suspense } from 'react';
import { getDashboardWorkspace, getUpcomingTasks } from './actions';
import { DashboardClientPage } from './client-page';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';

export default async function DashboardPage() {
    try {
    const [workspace,tasks]=await Promise.all([getDashboardWorkspace(),getUpcomingTasks()]);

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
    } catch {
        return <div className="space-y-6"><PageHeader title="Dashboard" /><UnavailableWorkspaceState description="Não foi possível carregar os indicadores. Recarregue a página; nenhum valor foi estimado." /></div>;
    }
}
