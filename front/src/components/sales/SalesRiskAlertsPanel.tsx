'use client';

import { AlertTriangle, Brain, ChevronRight, Loader2, X, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';
import type { SalesAlertAnalysis, SalesRiskAlert } from '@/app/(dashboard)/sales/tabs/dashboard-metrics';

interface SalesRiskAlertsPanelProps {
    alerts: SalesRiskAlert[];
    isLoadingAlerts: boolean;
    selectedAlert: SalesRiskAlert | null;
    isAnalyzing: boolean;
    aiAnalysis: SalesAlertAnalysis | null;
    onAnalyzeAlert: (alert: SalesRiskAlert) => void;
    onCloseModal: () => void;
}

export function SalesRiskAlertsPanel({
    alerts,
    isLoadingAlerts,
    selectedAlert,
    isAnalyzing,
    aiAnalysis,
    onAnalyzeAlert,
    onCloseModal,
}: SalesRiskAlertsPanelProps) {
    return (
        <>
            <div className="rounded-[var(--radius-panel)] border border-border bg-card p-8 flex flex-col space-y-6 shadow-control-ui transition-all hover:shadow-card-ui">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <div className="p-2 rounded-[var(--radius-panel)] bg-destructive-subtle">
                            <AlertTriangle className="w-4 h-4 text-destructive-readable" />
                        </div>
                        <h3 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Alertas de Risco AI</h3>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-destructive-subtle text-metadata-ui font-semibold text-foreground border border-border">
                        {alerts.length} ATIVOS
                    </span>
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 pr-2 scrollbar-thin scrollbar-thumb-muted max-h-[400px]">
                    {isLoadingAlerts ? (
                        <div className="flex flex-col items-center justify-center h-full space-y-2 py-12">
                            <Loader2 className="w-6 h-6 animate-spin" />
                            <span className="text-metadata-ui font-bold ds-case-default tracking-normal">Analisando Pipeline...</span>
                        </div>
                    ) : alerts.length === 0 ? (
                        <PremiumEmptyState
                            variant="compact"
                            icon={Zap}
                            title="Pipeline Saudável"
                            description="Nenhum alerta de risco detectado pela IA no momento."
                        />
                    ) : (
                        alerts.map((alert) => (
                            <button
                                key={alert.id}
                                type="button"
                                onClick={() => onAnalyzeAlert(alert)}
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
            </div>

            {selectedAlert && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
                    <div className="bg-card w-full max-w-lg rounded-[var(--radius-panel)] border border-border shadow-overlay-ui overflow-hidden animate-in zoom-in-95 duration-300">
                        <div className="flex items-center justify-between p-6 border-b border-border bg-muted/30">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-[var(--radius-panel)] bg-primary/10">
                                    <Brain className="w-5 h-5 text-primary" />
                                </div>
                                <div>
                                    <h3 className="text-body-ui font-semibold ds-case-default tracking-normal leading-normal">Análise de Risco IA</h3>
                                    <p className="text-metadata-ui font-bold text-muted-foreground mt-1">Investigação inteligente de gargalo</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="Fechar análise de risco"
                                onClick={onCloseModal}
                                className="p-1 rounded-full hover:bg-muted transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-8 space-y-6">
                            <div className="p-4 rounded-[var(--radius-panel)] border border-border bg-muted/20">
                                <div className="flex justify-between items-start mb-2">
                                    <p className="text-metadata-ui font-semibold ds-case-default tracking-normal text-primary">{selectedAlert.customer}</p>
                                    <span
                                        className={`text-metadata-ui font-semibold px-2 py-0.5 rounded-full border ${
                                            selectedAlert.severity === 'high'
                                                ? 'bg-destructive-subtle text-destructive-readable border-destructive/20'
                                                : 'bg-warning-subtle text-warning-readable border-warning/20'
                                        }`}
                                    >
                                        {selectedAlert.severity.toUpperCase()}
                                    </span>
                                </div>
                                <p className="text-body-ui font-bold">{selectedAlert.title}</p>
                                <p className="text-metadata-ui text-muted-foreground mt-1">{selectedAlert.message}</p>
                            </div>

                            <div className="space-y-4">
                                <h4 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground flex items-center gap-2">
                                    <Zap className="w-3 h-3" /> Resultado da IA
                                </h4>

                                {isAnalyzing ? (
                                    <div className="flex flex-col items-center justify-center py-8 space-y-3 opacity-50">
                                        <Loader2 className="w-8 h-8 animate-spin text-primary" />
                                        <p className="text-metadata-ui font-bold ds-case-default tracking-normal">Gemini processando dados do pedido...</p>
                                    </div>
                                ) : aiAnalysis ? (
                                    <div className="space-y-4 animate-in slide-in-from-bottom-2 duration-500">
                                        <div className="space-y-1.5 border-l-2 border-primary pl-4 py-1">
                                            <p className="text-metadata-ui font-semibold text-primary ds-case-default">Diagnóstico</p>
                                            <p className="text-metadata-ui font-medium leading-relaxed">{aiAnalysis.analysis}</p>
                                        </div>
                                        <div className="space-y-1.5 border-l-2 border-success pl-4 py-1">
                                            <p className="text-metadata-ui font-semibold text-success-readable ds-case-default">Sugestão de Ação</p>
                                            <p className="text-metadata-ui font-bold bg-success-subtle p-2 rounded-[var(--radius-panel)] border border-success/10">{aiAnalysis.suggestion}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-metadata-ui text-muted-foreground italic">Clique em analisar para obter insights.</p>
                                )}
                            </div>
                        </div>

                        <div className="p-6 bg-muted/30 border-t border-border flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={onCloseModal}
                                className="px-5 py-2.5 rounded-[var(--radius-panel)] text-metadata-ui font-semibold ds-case-default tracking-normal hover:bg-muted transition-colors"
                            >
                                Fechar
                            </button>
                            <button
                                type="button"
                                onClick={() => toast.info('Ação registrada no CRM')}
                                className="px-5 py-2.5 rounded-[var(--radius-panel)] bg-primary text-primary-foreground text-metadata-ui font-semibold ds-case-default tracking-normal shadow-overlay-ui shadow-primary/20 hover:scale-105 active:scale-95 transition-all"
                            >
                                Executar Sugestão
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
