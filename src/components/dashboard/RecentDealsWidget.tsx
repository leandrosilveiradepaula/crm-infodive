'use client';
import { useRouter } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { formatCompact, stageLabel } from '@/utils/analytics';
import type { DashboardRecentDeal } from '@/types/deal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Typography } from '@/components/ui/typography';
import { DashboardWidgetTitle } from './DashboardWidgetParts';

interface RecentDealsWidgetProps {
    deals: DashboardRecentDeal[];
}

export const RecentDealsWidget = ({ deals }: RecentDealsWidgetProps) => {
    const router = useRouter();
    return (
        <section className="ds-dashboard-widget">
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 mb-4">
                <DashboardWidgetTitle>Oportunidades recentes</DashboardWidgetTitle>
                <Button type="button" variant="link" size="sm" onClick={() => router.push('/pipeline')}>Ver todas</Button>
            </div>
            <div className="flex-1 space-y-2 min-w-0">
                {deals.length === 0 && <Typography variant="supporting">Nenhuma oportunidade recente.</Typography>}
                {deals.slice(0, 4).map(deal => {
                    const company = deal.account_name?.trim() || 'Empresa não informada';
                    const name = deal.name?.trim() || 'Oportunidade sem título';
                    const statusColor = deal.stage === 'won' ? 'bg-success-subtle text-success-readable' :
                        deal.stage === 'lost' ? 'bg-destructive-subtle text-foreground' : 'bg-surface-subtle text-foreground';
                    return (
                        <button key={deal.id} type="button" data-slot="dashboard-recent-deal"
                            className="focus-ring flex w-full min-w-0 items-start justify-between gap-3 rounded-[var(--radius-control)] border border-border p-3 text-left hover:bg-surface-subtle"
                            onClick={() => router.push('/pipeline?view=deal&id=' + encodeURIComponent(deal.id))}>
                            <span className="flex min-w-0 flex-1 items-start gap-2">
                                <span aria-hidden="true" className="ds-type-badge flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-surface-subtle text-foreground">{company.charAt(0)}</span>
                                <span className="min-w-0 flex-1">
                                    <Typography as="span" variant="record" className="block truncate" data-slot="dashboard-deal-company">{company}</Typography>
                                    <Typography as="span" variant="metadata" className="block break-words" data-slot="dashboard-deal-name">{name}</Typography>
                                </span>
                            </span>
                            <span className="flex max-w-[45%] shrink-0 flex-col items-end gap-1 text-right">
                                <Typography as="span" variant="record" className="tabular-nums">{formatCompact(deal.value)}</Typography>
                                <Badge variant="outline" className={"max-w-full whitespace-normal break-words text-right " + statusColor}>{stageLabel(deal.stage)}</Badge>
                            </span>
                        </button>
                    );
                })}
            </div>
            <Button type="button" variant="outline" className="w-full mt-4" onClick={() => router.push('/pipeline')}>
                <ArrowUpRight aria-hidden="true" /> Ver pipeline completo
            </Button>
        </section>
    );
};
