import { Suspense } from 'react';
import { getDashboardMetrics, getRecentDeals, getUpcomingTasks, getDashboardDeals } from './actions';
import { DashboardClientPage } from './client-page';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';

export default async function DashboardPage() {
    try {
    const [metrics, recentDeals, tasks, allDeals] = await Promise.all([
        getDashboardMetrics(),
        getRecentDeals(),
        getUpcomingTasks(),
        getDashboardDeals()
    ]);

    return (
        <Suspense fallback={<div className="p-8 text-foreground">Carregando dashboard...</div>}>
            <DashboardClientPage
                initialMetrics={metrics}
                initialRecentDeals={recentDeals}
                initialTasks={tasks}
                initialDeals={allDeals}
            />
        </Suspense>
    );
    } catch {
        return <div className="space-y-6"><PageHeader title="Dashboard" /><UnavailableWorkspaceState description="Não foi possível carregar os indicadores. Recarregue a página; nenhum valor foi estimado." /></div>;
    }
}
