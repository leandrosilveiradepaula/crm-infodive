'use client';

import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';
import { Button } from '@/components/ui/button';
import { type Automation } from '@/types/automation';
import { automationSummary, automationTriggerLabel } from './automation-presentation';
import { getAutomationHistory } from '@/api-clients/automations';

interface AutomationHistorySheetProps {
    automation: Automation | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function AutomationHistorySheet({ automation, open, onOpenChange }: AutomationHistorySheetProps) {
    const opener = useRef<HTMLElement | null>(null);
    useDialogBackgroundInert(open && Boolean(automation));
    const [loaded,setLoaded]=useState<Awaited<ReturnType<typeof getAutomationHistory>> | null>(null);
    const [failedId,setFailedId]=useState<string | null>(null);
    useEffect(()=>{
        if(!open||!automation?.id)return;
        const targetId=automation.id;
        let live=true;
        getAutomationHistory(automation.id).then(result=>{if(live){setFailedId(null);setLoaded(result);}})
            .catch(()=>{if(live)setFailedId(targetId);});
        return ()=>{live=false;};
    },[open,automation?.id]);
    if (!automation) return null;
    const data=loaded?.automation.id===automation.id?loaded:null;
    const error=failedId===automation.id&&!data;
    const displayed=data?.automation??automation;
    const summary=automationSummary([displayed]);
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                className="flex w-[calc(100%_-_2rem)] max-w-lg max-h-[90dvh] flex-col gap-0 overflow-hidden bg-card p-0"
                onOpenAutoFocus={() => {
                    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                }}
                onCloseAutoFocus={event => {
                    event.preventDefault();
                    const target = opener.current;
                    if (target?.isConnected) requestAnimationFrame(() => target.focus());
                }}
            >
                <div className="shrink-0 border-b border-border p-4 sm:p-6">
                    <DialogTitle className="leading-snug">Execuções de automação</DialogTitle>
                    <DialogDescription className="mt-1 break-words">{automation.name}</DialogDescription>
                </div>
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
                    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3">
                            <dt className="text-label-ui text-muted-foreground">Status configurado</dt>
                            <dd className="mt-1 text-body-ui font-semibold text-foreground">{displayed.runtimeState==='legacy'?'Legado preservado':displayed.runtimeState==='invalid'?'Configuração incompatível':displayed.enabled?'Habilitado':'Pausado'}</dd>
                        </div>
                        <div className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3">
                            <dt className="text-label-ui text-muted-foreground">Execuções registradas</dt>
                            <dd className="mt-1 text-section-title font-semibold text-foreground">{summary.executions}</dd>
                        </div>
                        <div className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3">
                            <dt className="text-label-ui text-muted-foreground">Taxa de sucesso</dt>
                            <dd className="mt-1 text-body-ui font-semibold text-foreground">{summary.successRate === null ? '—' : `${summary.successRate.toFixed(1)}%`}</dd>
                        </div>
                        <div className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3">
                            <dt className="text-label-ui text-muted-foreground">Falhas registradas</dt>
                            <dd className="mt-1 text-section-title font-semibold text-foreground">{displayed.failureCount || 0}</dd>
                        </div>
                        <div className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3"><dt className="text-label-ui text-muted-foreground">Eventos ignorados</dt><dd className="mt-1 text-section-title font-semibold text-foreground">{displayed.skippedCount || 0}</dd></div>
                    </dl>
                    <section aria-label="Histórico de execuções" className="space-y-2 rounded-[var(--radius-panel)] border border-border p-4">
                        <h3 className="text-section-title font-semibold text-foreground">Histórico de execuções</h3>
                        {displayed.runtimeState==='legacy'&&<p className="text-body-ui text-muted-foreground">Fluxo legado preservado, fora do executor atual. Contadores antigos não certificam execuções.</p>}
                        {error?<p role="alert" className="text-body-ui text-destructive-readable">Não foi possível consultar o histórico.</p>
                        :!data?<p role="status" className="text-body-ui text-muted-foreground">Consultando registros...</p>
                        :data.history.length===0?<p className="text-body-ui text-muted-foreground">Nenhuma execução registrada.</p>
                        :<><p className="text-metadata-ui text-muted-foreground">Últimas {data.history.length} execuções de {displayed.executionCount}.</p>
                            <ul className="space-y-2">{data.history.map(run=><li key={run.id} className="border-t border-border pt-2 text-body-ui">
                                <p className="font-semibold">{run.status==='success'?'Concluída':run.status==='failed'?'Falhou':'Ignorada'}</p>
                                <p>{automationTriggerLabel(run.trigger)} · {new Date(run.executedAt).toLocaleString('pt-BR')}{run.scheduledFor?' · Dia programado: '+run.scheduledFor.split('-').reverse().join('/'):''}</p>
                                {run.status==='success'?<p>{run.actionCount} tarefa(s) criada(s)</p>:<p className="text-muted-foreground">{run.error||'Nenhuma tarefa criada.'}</p>}
                            </li>)}</ul></>}
                    </section>
                </div>
                <div className="flex shrink-0 justify-end border-t border-border p-4 sm:px-6">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
