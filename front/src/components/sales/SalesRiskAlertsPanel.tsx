'use client';

import { ChevronRight, Loader2, Zap } from 'lucide-react';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';
import { WorkspacePanel, WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';
import type { SalesRiskAlert } from '@/app/(dashboard)/sales/tabs/dashboard-metrics';

interface SalesRiskAlertsPanelProps {
    alerts: SalesRiskAlert[];
    isLoadingAlerts: boolean;
    onSelectAlert?: (alert: SalesRiskAlert) => void;
}

export function SalesRiskAlertsPanel({
    alerts,
    isLoadingAlerts,
    onSelectAlert,
}: SalesRiskAlertsPanelProps) {
    return (
        <WorkspacePanel span="aside">
            <WorkspacePanelHeader
                as="h3"
                title="Alertas de risco"
                action={
                    <span className="ds-type-badge rounded-[var(--radius-control)] bg-destructive-subtle text-foreground px-2 py-1">
                        {alerts.length} ativos
                    </span>
                }
            />

            <div className="flex-1 overflow-y-auto space-y-3 pr-2 scrollbar-thin scrollbar-thumb-muted max-h-[400px]">
                {isLoadingAlerts ? (
                    <div className="flex flex-col items-center justify-center h-full space-y-2 py-12">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-metadata-ui font-bold ds-case-default tracking-normal">Carregando alertas...</span>
                    </div>
                ) : alerts.length === 0 ? (
                    <PremiumEmptyState
                        variant="compact"
                        icon={Zap}
                        title="Pipeline Saudável"
                        description="Nenhum alerta de risco detectado no momento."
                    />
                ) : (
                    alerts.map((alert) => (
                        <button
                            key={alert.id}
                            type="button"
                            onClick={() => onSelectAlert?.(alert)}
                            className="w-full text-left group p-3 rounded-[var(--radius-panel)] border border-border bg-card hover:border-primary/50 transition-all hover:bg-card relative overflow-hidden"
                        >
                            <div className="flex items-start gap-3">
                                <div
                                    className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                                        alert.severity === 'high'
                                            ? 'bg-destructive shadow-control-ui'
                                            : alert.severity === 'medium'
                                              ? 'bg-warning'
                                              : 'bg-primary'
                                    }`}
                                />
                                <div className="flex-1 min-w-0">
                                    <p className="text-metadata-ui font-semibold text-foreground truncate ds-case-default">{alert.customer || 'Cliente Desconhecido'}</p>
                                    <p className="text-metadata-ui font-bold text-muted-foreground truncate">{alert.title}</p>
                                    <p className="text-metadata-ui font-medium text-foreground mt-1 line-clamp-2 leading-tight">{alert.message}</p>
                                </div>
                                <ChevronRight className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-transform group-hover:translate-x-0.5" />
                            </div>
                            <div className="mt-2 flex items-center justify-between">
                                <span className="text-metadata-ui font-semibold px-1.5 py-0.5 bg-muted rounded text-muted-foreground ds-case-default">{alert.type.replace('_', ' ')}</span>
                                {alert.days > 0 && <span className="text-metadata-ui font-bold text-destructive-readable">{alert.days}d parados</span>}
                            </div>
                        </button>
                    ))
                )}
            </div>
        </WorkspacePanel>
    );
}
