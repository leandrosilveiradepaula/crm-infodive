'use client';
import { DashboardWidgetTitle } from './DashboardWidgetParts';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { AccessibleChart } from '@/components/charts/AccessibleChart';
import { formatCompact } from '@/utils/analytics';

interface SalesChartWidgetProps {
    data: { name: string; revenue: number; deals: number }[];
}

export const SalesChartWidget = ({ data }: SalesChartWidgetProps) => {
    const displayData = data.map(m => ({
        name: m.name,
        sales: m.revenue,
        deals: m.deals
    }));

    const hasRevenue = displayData.some(point => point.sales !== 0);
    const wonCount = displayData.reduce((total, point) => total + point.deals, 0);
    const periodStart = displayData[0]?.name;
    const periodEnd = displayData.at(-1)?.name;
    const totalRevenue = displayData.reduce((total, point) => total + point.sales, 0);

    return (
        <div className="ds-dashboard-widget">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-3 shrink-0">
                <div>
                    <DashboardWidgetTitle>Valor de oportunidades ganhas</DashboardWidgetTitle>
                    <p className="ds-type-metadata text-muted-foreground mt-1">Por data de fechamento{periodStart && periodEnd ? ` · ${periodStart}${periodStart !== periodEnd ? ` a ${periodEnd}` : ''}` : ''}</p>
                </div>
                <p className="ds-type-emphasis text-foreground tabular-nums">{formatCompact(totalRevenue)}</p>
            </div>

            <div data-slot="dashboard-sales-plot" data-empty={!hasRevenue} className={hasRevenue ? "min-w-0 h-[var(--ds-dashboard-chart-height)] shrink-0" : "min-w-0 ds-dashboard-chart-empty"}>
                <AccessibleChart label="Vendas e negócios por período" entries={displayData.map((point) => `${point.name}: vendas ${point.sales.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}, ${point.deals} negócios`)}>
                {hasRevenue ? <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={displayData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.3} />
                        <XAxis
                            dataKey="name"
                            axisLine={false}
                            tickLine={false}
                            tick={false}
                            dy={10}
                        />
                        <YAxis
                            axisLine={false}
                            tickLine={false}
                            tick={false}
                            tickFormatter={(value) => `R$${value / 1000}k`}
                        />
                        <Tooltip
                            cursor={{ stroke: 'var(--primary)', strokeWidth: 1, strokeDasharray: '4 4' }}
                            content={({ active, payload, label }) => {
                                if (active && payload && payload.length) {
                                    return (
                                        <div className="glass-card p-4 shadow-card-ui rounded-[var(--radius-panel)] animate-in fade-in zoom-in-95 duration-200">
                                            <p className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground mb-2">{label}</p>
                                            <div className="space-y-1">
                                                <div className="flex justify-between gap-8 items-center">
                                                    <span className="text-metadata-ui font-bold text-muted-foreground ds-case-default">Volume (R$):</span>
                                                    <span className="text-body-ui font-semibold text-foreground">
                                                        {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(payload[0].value as number)}
                                                    </span>
                                                </div>
                                                <div className="flex justify-between gap-8 items-center">
                                                    <span className="text-metadata-ui font-bold text-primary ds-case-default">Oportunidades:</span>
                                                    <span className="text-body-ui font-semibold text-primary">{payload[0].payload.deals}</span>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                }
                                return null;
                            }}
                        />
                        <Area
                            type="monotone"
                            dataKey="sales"
                            stroke="var(--primary)"
                            strokeWidth={2}
                            isAnimationActive={false}
                            fillOpacity={1}
                            fill="var(--surface-subtle)"
                        />
                    </AreaChart>
                </ResponsiveContainer> : <p role="status" className="ds-dashboard-empty ds-type-body text-muted-foreground">{wonCount > 0 ? `${wonCount} ${wonCount === 1 ? 'oportunidade ganha' : 'oportunidades ganhas'}, sem valor registrado no período.` : 'Nenhuma oportunidade ganha no período selecionado.'}</p>}
                </AccessibleChart>
            </div>
        </div>
    );
};
