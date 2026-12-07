'use client';
import { useRouter } from 'next/navigation';
import { formatCompact, stageLabel } from '@crm/back/contracts/analytics';
import type { DashboardRecentDeal } from '@crm/back/contracts/deal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { Typography } from '@/components/ui/typography';
import { DashboardWidgetHeader } from './DashboardWidgetParts';
import { WorkspacePanel } from '@/components/layout/WorkspaceComposition';

interface RecentDealsWidgetProps {
    deals: DashboardRecentDeal[];
}

export const RecentDealsWidget = ({ deals }: RecentDealsWidgetProps) => {
    const router = useRouter();
    return (
        <WorkspacePanel className="ds-dashboard-widget">
            <DashboardWidgetHeader title="Oportunidades recentes" description="Últimas oportunidades registradas"
                action={<Button type="button" variant="link" size="sm" onClick={() => router.push('/pipeline')}>Ver pipeline</Button>} />
            <div className="divide-y divide-border min-w-0">
                {deals.length === 0 && <Typography variant="supporting">Nenhuma oportunidade recente.</Typography>}
                {deals.slice(0, 4).map(deal => {
                    const company = deal.account_name?.trim() || 'Empresa não informada';
                    const name = deal.name?.trim() || 'Oportunidade sem título';
                    const statusColor = deal.stage === 'won' ? 'bg-success-subtle text-success-readable' :
                        deal.stage === 'lost' ? 'bg-destructive-subtle text-foreground' : 'bg-surface-subtle text-foreground';
                    return (
                        <div key={deal.id} className="flex min-w-0 items-center gap-1">
                        <button type="button" data-slot="dashboard-recent-deal"
                            className="focus-ring flex flex-1 min-w-0 items-start justify-between gap-3 px-2 py-3 text-left hover:bg-surface-subtle"
                            onClick={() => router.push('/pipeline?dealId=' + encodeURIComponent(deal.id))}>
                            <span className="flex min-w-0 flex-1 items-start gap-2">
                                <span aria-hidden="true" className="ds-type-badge flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-surface-subtle text-foreground">{company.charAt(0)}</span>
                                <span className="min-w-0 flex-1">
                                    <Typography as="span" variant="record" className="block [overflow-wrap:anywhere]" data-slot="dashboard-deal-company">{company}</Typography>
                                    <Typography as="span" variant="metadata" className="block [overflow-wrap:anywhere]" data-slot="dashboard-deal-name">{name}</Typography>
                                </span>
                            </span>
                            <span className="flex max-w-[45%] shrink-0 flex-col items-end gap-1 text-right">
                                <Typography as="span" variant="record" className="tabular-nums">{formatCompact(deal.value)}</Typography>
                                <Badge variant="outline" className={"max-w-full whitespace-normal break-words text-right " + statusColor}>{stageLabel(deal.stage)}</Badge>
                            </span>
                        </button>
                        <RowActionsMenu label={`Ações da oportunidade ${name}`} actions={[
                            {label:'Abrir no Pipeline',onAction:()=>router.push('/pipeline?dealId='+encodeURIComponent(deal.id))}
                        ]} />
                        </div>
                    );
                })}
            </div>
        </WorkspacePanel>
    );
};
