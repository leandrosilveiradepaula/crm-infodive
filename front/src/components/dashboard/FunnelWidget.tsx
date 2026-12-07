'use client';
import { DashboardWidgetHeader } from './DashboardWidgetParts';
import { WorkspacePanel } from '@/components/layout/WorkspaceComposition';
import { Activity } from 'lucide-react';
import { formatCompact, stageLabel } from '@crm/back/contracts/analytics';
import type { DashboardMetrics } from '@/hooks/useDashboardMetrics';

interface FunnelWidgetProps {
    data: DashboardMetrics['dealsByStage'];
}

/** Actual stage totals, with a zero-safe proportional track. Values and counts
 * remain readable without relying on chart hover, SVG labels or color. */
export const FunnelWidget = ({ data }: FunnelWidgetProps) => {
    const maxValue = Math.max(0, ...data.map(stage => stage.value));
    const order = ['qualification', 'proposal', 'negotiation', 'won', 'lost'];
    const tone = (stage: string) => {
        switch (stage) {
            case 'qualification': return 'bg-stage-qualification';
            case 'proposal': return 'bg-stage-proposal';
            case 'negotiation': return 'bg-stage-negotiation';
            case 'won': return 'bg-stage-won';
            case 'lost': return 'bg-stage-lost';
            default: return 'bg-primary';
        }
    };
    const stages = [...data].sort((a, b) => {
        const index = (stage: string) => order.includes(stage) ? order.indexOf(stage) : order.length;
        return index(a.stage) - index(b.stage);
    });
    return (
        <WorkspacePanel className="ds-dashboard-widget">
            <DashboardWidgetHeader title={<><Activity className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />Funil de vendas</>}
                description="Oportunidades ativas por etapa" />
            <div role="list" aria-label="Etapas do funil" className="space-y-3">
                {stages.length === 0 && <p role="listitem" className="ds-type-body text-muted-foreground">Nenhuma etapa com dados disponíveis.</p>}
                {stages.map(stage => (
                    <div key={stage.stage} role="listitem" className="min-w-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-1">
                            <span className="ds-type-record text-foreground">{stageLabel(stage.stage)} <span className="ds-type-metadata text-muted-foreground">· {stage.count}</span></span>
                            <span className="ds-type-label text-foreground tabular-nums">{formatCompact(stage.value)}</span>
                        </div>
                        <div className="ds-dashboard-funnel-track mt-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <div className={'h-full rounded-full ' + tone(stage.stage)} style={{ width: maxValue > 0 ? Math.max(0, Math.min(100, stage.value / maxValue * 100)) + '%' : '0%' }} />
                        </div>
                    </div>
                ))}
            </div>
        </WorkspacePanel>
    );
};
