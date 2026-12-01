'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, RefreshCw, Save } from 'lucide-react';
import { getPipelineStages, savePipelineStages } from '@/app/(dashboard)/settings/actions';
import { PIPELINE_STAGE_LABELS, samePipelineOrder, type PipelineOrderSnapshot, type PipelineStageId } from '@/lib/pipeline-order';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

export function PipelineSettings() {
    const [snapshot, setSnapshot] = useState<PipelineOrderSnapshot | null>(null);
    const [order, setOrder] = useState<PipelineStageId[]>([]);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');
    const inFlight = useRef(false);
    const load = useCallback(async () => {
        if (inFlight.current) return;
        inFlight.current = true; setBusy(true); setError(''); setSnapshot(null); setOrder([]);
        try {
            const result = await getPipelineStages();
            setSnapshot(result); setOrder(result.order);
        } catch { setError('Configuração indisponível. Recarregue para consultar a ordem real.'); }
        finally { inFlight.current = false; setBusy(false); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const move = (index: number, delta: number) => {
        if (busy || !snapshot?.canManage || index + delta < 0 || index + delta >= order.length) return;
        setOrder(current => { const next = [...current]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; return next; });
    };
    const save = async () => {
        if (inFlight.current || !snapshot?.canManage || samePipelineOrder(order, snapshot.order)) return;
        inFlight.current = true; setBusy(true); setError('');
        try {
            const result = await savePipelineStages(order, snapshot.revision);
            if (!result.success) { setError(result.error); setSnapshot(null); return; }
            setSnapshot(result.data); setOrder(result.data.order); toast.success('Ordem do funil salva.');
        } catch { setSnapshot(null); setError('Gravação não confirmada. Recarregue antes de tentar novamente.'); }
        finally { inFlight.current = false; setBusy(false); }
    };
    return (
        <div className="ds-settings-form space-y-4">
            <div className="space-y-1">
                <h3 className="ds-type-section-title text-foreground">Ordem das etapas do funil</h3>
                <p className="ds-type-body text-muted-foreground">Organize as cinco etapas comerciais do quadro. Os nomes, as probabilidades, o histórico e as regras de ganho e perda permanecem fixos. A configuração antiga é preservada, sem conversão automática.</p>
            </div>
            {error && <p role="alert" className="ds-type-body text-foreground rounded-[var(--radius-panel)] border border-border bg-card p-[var(--ds-card-padding-inline)]">{error}</p>}
            {busy && <p role="status" className="ds-type-body text-muted-foreground">{snapshot ? 'Salvando ordem...' : 'Consultando configuração...'}</p>}
            {snapshot && <>
                <p className="ds-type-body text-muted-foreground">{snapshot.revision ? 'Ordem personalizada da organização.' : 'Ordem padrão do CRM.'}{!snapshot.canManage && ' Somente leitura para seu perfil.'}</p>
                <ol aria-label="Ordem das etapas" className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card divide-y divide-border">
                    {order.map((id, index) => <li key={id} data-pipeline-stage-id={id} className="flex min-w-0 items-center gap-3 p-[var(--ds-card-padding-inline)]">
                        <span className="ds-type-label text-muted-foreground tabular-nums">{index + 1}</span>
                        <span className="min-w-0 flex-1 ds-type-body text-foreground">{PIPELINE_STAGE_LABELS[id]}</span>
                        {snapshot.canManage && <div className="flex shrink-0 gap-1">
                            <Button type="button" variant="outline" size="icon" aria-label={`Mover ${PIPELINE_STAGE_LABELS[id]} para cima`} disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" /></Button>
                            <Button type="button" variant="outline" size="icon" aria-label={`Mover ${PIPELINE_STAGE_LABELS[id]} para baixo`} disabled={busy || index === order.length - 1} onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" /></Button>
                        </div>}
                    </li>)}
                </ol>
            </>}
            <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={() => void load()}><RefreshCw aria-hidden="true" /> Recarregar</Button>
                {snapshot?.canManage && <Button type="button" disabled={busy || samePipelineOrder(order, snapshot.order)} onClick={() => void save()}><Save aria-hidden="true" /> Salvar ordem</Button>}
            </div>
        </div>
    );
}
