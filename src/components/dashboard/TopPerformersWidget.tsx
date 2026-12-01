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
            <DashboardWidgetTitle className="mb-3 shrink-0">
                <Users className="h-4 w-4 text-primary" />
                Líderes de Desempenho
            </DashboardWidgetTitle>
            <div className="space-y-1">
                {data.length === 0 && <p className="ds-dashboard-empty ds-type-body text-muted-foreground">Nenhum resultado de desempenho no período.</p>}
                {data.slice(0, 5).map((performer, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 p-2 rounded-[var(--radius-control)] border-b border-border last:border-b-0 min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                            <div className="w-8 h-8 shrink-0 rounded-[var(--radius-control)] bg-surface-subtle text-foreground flex items-center justify-center ds-type-badge">
                                {performer.owner.split(' ').map(n => n[0]).join('').slice(0, 2)}
                            </div>
                            <div className="min-w-0">
                                <p className="ds-type-record text-foreground break-words">{performer.owner}</p>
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
