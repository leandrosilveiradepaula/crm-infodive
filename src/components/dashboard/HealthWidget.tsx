'use client';
import { Button } from '@/components/ui/button';
import { DashboardWidgetHeader } from './DashboardWidgetParts';
import { WorkspacePanel } from '@/components/layout/WorkspaceComposition';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import type { DashboardMetrics } from '../../hooks/useDashboardMetrics';

interface HealthWidgetProps {
    metrics: DashboardMetrics;
}

export const HealthWidget = ({ metrics }: HealthWidgetProps) => {
    const router = useRouter();

    return (
        <WorkspacePanel className="ds-dashboard-widget">
            <DashboardWidgetHeader title={<><ShieldCheck className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />Saúde do pipeline</>}
                description="Conversão e oportunidades paradas" />

            <div className="space-y-3">
                {/* Health Gauge */}
                <div className="relative pt-1">
                    <div className="flex items-end gap-3 mb-2">
                        <span className={`ds-type-metric tabular-nums ${metrics.healthScore > 7 ? 'text-success-readable' : metrics.healthScore > 4 ? 'text-warning-readable' : 'text-destructive-readable'}`}>
                            {metrics.healthScore}
                        </span>
                        <div className="mb-1.5 ds-type-metadata text-muted-foreground">Índice heurístico / 10</div>
                    </div>
                    <div className="w-full bg-surface-subtle h-3 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-1000 shadow-card-ui ${metrics.healthScore > 7 ? 'bg-success' : metrics.healthScore > 4 ? 'bg-warning' : 'bg-destructive'}`}
                            style={{ width: `${metrics.healthScore * 10}%` }}
                        />
                    </div>
                </div>

                <div className="space-y-3">
                    <div className="flex justify-between items-center text-metadata-ui font-medium">
                        <span className="text-muted-foreground">Taxa de Conversão</span>
                        <span className="text-foreground">{metrics.winRate.toFixed(1)}%</span>
                    </div>
                    <div className="w-full bg-surface-subtle h-1.5 rounded-full overflow-hidden">
                        <div className="bg-primary h-full rounded-full" style={{ width: `${Math.min(metrics.winRate, 100)}%` }}></div>
                    </div>

                    <div className="flex justify-between items-center text-metadata-ui font-medium pt-2">
                        <span className="text-muted-foreground">Oportunidades há mais de 14 dias na etapa</span>
                        <span className={metrics.stagnantDeals > 5 ? 'text-destructive-readable' : 'text-foreground'}>{metrics.stagnantDeals}</span>
                    </div>
                </div>
            </div>

            <div className="mt-4 shrink-0">
                <Button type="button" variant="outline" className="w-full" onClick={() => router.push('/reports')}>
                    Ver Relatório Detalhado
                </Button>
            </div>
        </WorkspacePanel>
    );
};
