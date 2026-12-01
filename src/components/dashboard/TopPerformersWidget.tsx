'use client';
import { DashboardWidgetTitle } from './DashboardWidgetParts';
import { Users } from 'lucide-react';
import { formatCompact } from '../../utils/analytics';
import type { DashboardMetrics } from '../../hooks/useDashboardMetrics';

interface TopPerformersWidgetProps {
    data: DashboardMetrics['dealsByOwner'];
}

export const TopPerformersWidget = ({ data }: TopPerformersWidgetProps) => {
    return (
        <div className="ds-dashboard-widget">
            <DashboardWidgetTitle className="mb-4 shrink-0">
                <Users className="h-4 w-4 text-primary" />
                Líderes de Desempenho
            </DashboardWidgetTitle>
            <div className="space-y-2">
                {data.slice(0, 5).map((performer, i) => (
                    <div key={i} className="flex items-center justify-between p-2.5 bg-surface-subtle rounded-[var(--radius-panel)] border border-border min-w-0">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-[var(--radius-control)] bg-primary text-primary-foreground flex items-center justify-center text-metadata-ui font-semibold shadow-card-ui shadow-primary/20">
                                {performer.owner.split(' ').map(n => n[0]).join('').slice(0, 2)}
                            </div>
                            <div>
                                <p className="ds-type-record text-foreground">{performer.owner}</p>
                                <p className="ds-type-metadata text-muted-foreground">{performer.count} oportunidades</p>
                            </div>
                        </div>
                        <div className="text-right">
                            <p className="ds-type-record tabular-nums text-foreground">
                                {formatCompact(performer.value)}
                            </p>
                            <p className="ds-type-metadata text-success-readable">{performer.won} ganhos</p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};
