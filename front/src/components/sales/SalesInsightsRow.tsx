'use client';

import { ArrowUpRight, Calendar, Target, Zap } from 'lucide-react';
import { formatCurrency } from '@/utils/format';
import type { HeatmapWeek } from '@/app/(dashboard)/sales/tabs/dashboard-metrics';

interface SalesInsightsRowProps {
    heatmapWeeks: HeatmapWeek[];
    completedOrdersCount: number;
    totalOrdersCount: number;
    overdueInstallments: number;
    pendingInvoicesCount: number;
    onNavigateToOrders: (filter?: string) => void;
}

export function SalesInsightsRow({
    heatmapWeeks,
    completedOrdersCount,
    totalOrdersCount,
    overdueInstallments,
    pendingInvoicesCount,
    onNavigateToOrders,
}: SalesInsightsRowProps) {
    return (
        <div className="grid gap-4 md:grid-cols-4">
            {/* Receivables Heatmap Area */}
            <div className="md:col-span-2 rounded-[var(--radius-panel)] border border-border bg-card p-8 flex flex-col shadow-control-ui transition-all hover:shadow-card-ui">
                <div className="flex items-center gap-2 mb-6">
                    <div className="p-2 rounded-[var(--radius-panel)] bg-warning-subtle">
                        <Calendar className="w-4 h-4 text-warning-readable" />
                    </div>
                    <h3 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Heatmap de Recebíveis (8 Semanas)</h3>
                </div>
                <div className="grid grid-cols-4 gap-2 h-full">
                    {heatmapWeeks.map((week, idx) => {
                        const tintPercent = Math.round((0.05 + week.intensity * 0.2) * 100);
                        return (
                            <div
                                key={idx}
                                className="group relative rounded-[var(--radius-panel)] border border-border/50 p-3 flex flex-col justify-between transition-all hover:scale-[1.02] hover:shadow-overlay-ui"
                                style={{
                                    background: `color-mix(in oklch, var(--warning) ${tintPercent}%, transparent)`,
                                    borderColor: week.intensity > 0.5 ? 'color-mix(in oklch, var(--warning) 40%, transparent)' : 'var(--border)',
                                }}
                            >
                                <div className="text-metadata-ui font-semibold ds-case-default tracking-normal text-foreground">{week.label}</div>
                                <div className="text-metadata-ui font-semibold text-foreground bg-card inline-block rounded px-1 mt-1">{formatCurrency(week.amount)}</div>

                                <div className="absolute inset-0 opacity-0 group-hover:opacity-100 bg-background flex items-center justify-center p-2 rounded-[var(--radius-panel)] transition-opacity pointer-events-none border border-warning/30">
                                    <span className="text-metadata-ui font-semibold text-foreground leading-tight text-center">
                                        {week.dateRange}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Health Indicator */}
            <div className="rounded-[var(--radius-panel)] border border-border bg-card p-8 space-y-4 shadow-control-ui transition-all hover:shadow-card-ui">
                <div className="flex items-center gap-2">
                    <div className="p-2 rounded-[var(--radius-panel)] bg-success-subtle">
                        <Target className="w-4 h-4 text-success-readable" />
                    </div>
                    <h3 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Saúde do Pipeline</h3>
                </div>
                <div className="space-y-3">
                    <div className="flex justify-between items-center">
                        <span className="text-metadata-ui text-muted-foreground">Ciclo Completo</span>
                        <span className="text-body-ui font-bold text-foreground">{completedOrdersCount} / {totalOrdersCount}</span>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                        <div
                            className="ds-gradient-context from-primary to-success-subtle h-full rounded-full transition-all duration-700"
                            style={{ width: totalOrdersCount > 0 ? `${(completedOrdersCount / totalOrdersCount) * 100}%` : '0%' }}
                        />
                    </div>
                    <div className="flex justify-between items-center pt-1">
                        <span className="text-metadata-ui text-muted-foreground font-bold">VENCIDAS:</span>
                        <span className="text-metadata-ui font-semibold text-foreground">{overdueInstallments}</span>
                    </div>
                </div>
            </div>

            {/* Quick Actions */}
            <div className="rounded-[var(--radius-panel)] border border-border bg-card p-8 space-y-4 shadow-control-ui transition-all hover:shadow-card-ui">
                <div className="flex items-center gap-2">
                    <div className="p-2 rounded-[var(--radius-panel)] bg-warning-subtle">
                        <Zap className="w-4 h-4 text-warning-readable" />
                    </div>
                    <h3 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Ações Rápidas</h3>
                </div>
                <div className="space-y-2">
                    {pendingInvoicesCount > 0 && (
                        <button
                            type="button"
                            onClick={() => onNavigateToOrders('pedido_gerado')}
                            className="w-full flex items-center justify-between px-3 py-2 rounded-[var(--radius-panel)] bg-warning-subtle border border-border hover:bg-muted transition-all text-left"
                        >
                            <span className="text-metadata-ui font-bold text-foreground">{pendingInvoicesCount} NF PEN.</span>
                            <ArrowUpRight className="w-3 h-3 text-warning-readable" />
                        </button>
                    )}
                    {overdueInstallments > 0 && (
                        <button
                            type="button"
                            onClick={() => onNavigateToOrders()}
                            className="w-full flex items-center justify-between px-3 py-2 rounded-[var(--radius-panel)] bg-destructive-subtle border border-border hover:bg-muted transition-all text-left"
                        >
                            <span className="text-metadata-ui font-bold text-foreground">{overdueInstallments} VENCIDOS</span>
                            <ArrowUpRight className="w-3 h-3 text-destructive-readable" />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
