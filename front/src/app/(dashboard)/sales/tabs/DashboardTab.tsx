'use client';

import React, { useMemo } from 'react';
import { SalesOrder } from '@/hooks/useSalesOrders';
import { formatCurrency } from '@/utils/format';
import { Clock, FileText, ShoppingBag, TrendingUp } from 'lucide-react';
import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { AccessibleChart } from '@/components/charts/AccessibleChart';
import { toast } from 'sonner';
import { StatsGrid, type StatItem } from '@/components/layout/StatsGrid';
import { SalesRiskAlertsPanel } from '@/components/sales/SalesRiskAlertsPanel';
import { SalesSecondaryCharts } from '@/components/sales/SalesSecondaryCharts';
import { SalesInsightsRow } from '@/components/sales/SalesInsightsRow';
import {
    computeSalesDashboardMetrics,
    type SalesAlertAnalysis,
    type SalesRiskAlert,
} from './dashboard-metrics';

interface DashboardTabProps {
    orders: SalesOrder[];
    onNavigateToOrders: (filter?: string) => void;
}

export function DashboardTab({ orders, onNavigateToOrders }: DashboardTabProps) {
    const [alerts, setAlerts] = React.useState<SalesRiskAlert[]>([]);
    const [isLoadingAlerts, setIsLoadingAlerts] = React.useState(true);
    const [selectedAlert, setSelectedAlert] = React.useState<SalesRiskAlert | null>(null);
    const [isAnalyzing, setIsAnalyzing] = React.useState(false);
    const [aiAnalysis, setAiAnalysis] = React.useState<SalesAlertAnalysis | null>(null);

    React.useEffect(() => {
        const fetchAlerts = async () => {
            try {
                const res = await fetch('/api/sales/alerts');
                const data = await res.json();
                if (data.success) {
                    setAlerts(data.alerts);
                }
            } catch {
                toast.error('Não foi possível carregar os alertas.');
            } finally {
                setIsLoadingAlerts(false);
            }
        };
        fetchAlerts();
    }, []);

    const handleDeepAnalysis = async (alert: SalesRiskAlert) => {
        setSelectedAlert(alert);
        setIsAnalyzing(true);
        setAiAnalysis(null);
        try {
            const res = await fetch('/api/sales/alerts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: alert.orderId, alertType: alert.type }),
            });
            const data = await res.json();
            if (data.success) {
                setAiAnalysis(data.data);
            } else {
                toast.error('Falha na análise da IA');
            }
        } catch {
            toast.error('Erro ao conectar com o serviço de IA');
        } finally {
            setIsAnalyzing(false);
        }
    };

    const metrics = useMemo(() => computeSalesDashboardMetrics(orders), [orders]);

    const stats: StatItem[] = [
        {
            label: 'Total em Vendas',
            value: formatCurrency(metrics.totalSalesValue),
            description: 'Valor bruto consolidado',
            icon: TrendingUp,
            tone: 'primary',
        },
        {
            label: 'Pedidos Ativos',
            value: metrics.activeOrdersCount.toString(),
            description: 'Ciclo em andamento',
            icon: ShoppingBag,
            tone: 'info',
            onClick: () => onNavigateToOrders('active'),
        },
        {
            label: 'Média de Faturamento',
            value: `${metrics.avgDays} dias`,
            description: 'Eficiência logística',
            icon: Clock,
            tone: 'success',
        },
        {
            label: 'NFs Pendentes',
            value: metrics.pendingInvoicesCount.toString(),
            description: 'Aguardando faturamento',
            icon: FileText,
            tone: 'warning',
            onClick: () => onNavigateToOrders('pedido_gerado'),
        },
    ];

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <StatsGrid items={stats} />

            <div className="grid gap-8 lg:grid-cols-3">
                {/* MAIN ANALYTICS: Cash Flow Projection */}
                <div className="lg:col-span-2 space-y-8">
                    <div className="rounded-[var(--radius-panel)] border border-border bg-card p-8 flex flex-col shadow-control-ui transition-all hover:shadow-card-ui">
                        <div className="flex items-center justify-between mb-8">
                            <div className="flex items-center gap-2">
                                <div className="p-2 rounded-[var(--radius-panel)] bg-primary/10">
                                    <TrendingUp className="w-4 h-4 text-primary" />
                                </div>
                                <div>
                                    <h3 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Projeção de Fluxo de Caixa</h3>
                                    <p className="text-metadata-ui text-muted-foreground mt-0.5">Expectativa de recebimento acumulado para os próximos 90 dias</p>
                                </div>
                            </div>
                            <div className="text-right">
                                <span className="text-metadata-ui font-semibold ds-case-default text-muted-foreground">Total Projetado</span>
                                <div className="text-section-title font-semibold text-primary">{formatCurrency(metrics.currentCumulative)}</div>
                            </div>
                        </div>

                        <div className="h-[320px] w-full">
                            <AccessibleChart
                                label="Fluxo de caixa por semana"
                                entries={metrics.cashFlowData.map(
                                    (point) =>
                                        `${point.date}: recebimento ${formatCurrency(point.amount)}, acumulado ${formatCurrency(point.cumulative)}`,
                                )}
                            >
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={metrics.cashFlowData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="colorCumulative" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.3} />
                                                <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                                        <XAxis
                                            dataKey="date"
                                            axisLine={false}
                                            tickLine={false}
                                            tick={false}
                                        />
                                        <YAxis
                                            axisLine={false}
                                            tickLine={false}
                                            tick={false}
                                            tickFormatter={(val) => `R$ ${val / 1000}k`}
                                        />
                                        <Tooltip
                                            content={({ active, payload }) => {
                                                if (active && payload && payload.length) {
                                                    return (
                                                        <div className="glass-card p-4 border border-border/50 shadow-overlay-ui animate-in fade-in zoom-in-95 duration-200">
                                                            <p className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground mb-2">Semana de {payload[0].payload.date}</p>
                                                            <div className="space-y-1">
                                                                <div className="flex justify-between gap-8 items-center">
                                                                    <span className="text-metadata-ui font-bold text-muted-foreground">RECEBIMENTO:</span>
                                                                    <span className="text-metadata-ui font-semibold text-foreground">{formatCurrency(payload[0].payload.amount)}</span>
                                                                </div>
                                                                <div className="flex justify-between gap-8 items-center">
                                                                    <span className="text-metadata-ui font-bold text-primary">ACUMULADO:</span>
                                                                    <span className="text-body-ui font-semibold text-primary">{formatCurrency(payload[0].payload.cumulative)}</span>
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
                                            dataKey="cumulative"
                                            stroke="var(--primary)"
                                            strokeWidth={3}
                                            fillOpacity={1}
                                            fill="url(#colorCumulative)"
                                            animationDuration={2000}
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </AccessibleChart>
                        </div>
                    </div>
                </div>

                {/* AI RISK ALERTS SECTION */}
                <SalesRiskAlertsPanel
                    alerts={alerts}
                    isLoadingAlerts={isLoadingAlerts}
                    selectedAlert={selectedAlert}
                    isAnalyzing={isAnalyzing}
                    aiAnalysis={aiAnalysis}
                    onAnalyzeAlert={handleDeepAnalysis}
                    onCloseModal={() => setSelectedAlert(null)}
                />
            </div>

            <SalesSecondaryCharts statusData={metrics.statusData} entityData={metrics.entityData} />

            <SalesInsightsRow
                heatmapWeeks={metrics.heatmapWeeks}
                completedOrdersCount={metrics.completedOrdersCount}
                totalOrdersCount={orders.length}
                overdueInstallments={metrics.overdueInstallments}
                pendingInvoicesCount={metrics.pendingInvoicesCount}
                onNavigateToOrders={onNavigateToOrders}
            />
        </div>
    );
}
