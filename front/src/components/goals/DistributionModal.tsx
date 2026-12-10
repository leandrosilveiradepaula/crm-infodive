'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { PlanningDistribution, PlanningScenario } from '@crm/back/contracts/planning';
import { applyPlanningScenario, previewPlanningDistribution } from '@/api-clients/planning';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { NativeSelect } from '@/components/ui/native-select';

type Weights = { seller_id: string; weight: number }[];

const formatCents = (cents: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const errorMessage = (error: unknown) =>
    error instanceof Error && error.message ? error.message : 'Não foi possível concluir. Tente novamente.';

/** Applies a saved Scenario to the Sellers' goals. Amounts and validity come from the server. */
export function DistributionModal({ scenario, onClose }: {
    scenario: Pick<PlanningScenario, 'id' | 'name'>;
    onClose: () => void;
}) {
    const currentYear = new Date().getFullYear();
    const [year, setYear] = useState(currentYear);
    /** `null` until the Admin changes a weight: the server splits equally. */
    const [weights, setWeights] = useState<Weights | null>(null);
    const [preview, setPreview] = useState<{ key: string; data: PlanningDistribution } | null>(null);
    const [error, setError] = useState<{ key: string; message: string } | null>(null);
    const [saving, setSaving] = useState(false);
    /** One key per distinct request, so retrying the same one cannot apply twice. */
    const idempotency = useRef<{ request: string; key: string } | null>(null);
    const requestKey = JSON.stringify({ year, weights });

    useEffect(() => {
        let current = true;
        const key = JSON.stringify({ year, weights });
        previewPlanningDistribution({ scenario_id: scenario.id, year, weights }).then((data) => {
            if (current) setPreview({ key, data });
        }, (failure: unknown) => {
            if (current) setError({ key, message: errorMessage(failure) });
        });
        return () => { current = false; };
    }, [scenario.id, year, weights]);

    const data = preview?.data;
    const upToDate = preview?.key === requestKey;
    const loadError = error?.key === requestKey ? error.message : null;

    const changeWeight = (sellerId: string, value: string) => {
        if (!data) return;
        const base = weights ?? data.sellers.map(({ seller_id, weight }) => ({ seller_id, weight }));
        const typed = Math.round(Math.min(100, Math.max(0, Number(value) || 0)) * 100) / 100;
        setWeights(base.map((item) => (item.seller_id === sellerId ? { ...item, weight: typed } : item)));
    };

    const apply = async () => {
        if (!data) return;
        const input = {
            scenario_id: scenario.id, year,
            weights: data.sellers.map(({ seller_id, weight }) => ({ seller_id, weight })),
        };
        const request = JSON.stringify(input);
        if (idempotency.current?.request !== request) idempotency.current = { request, key: crypto.randomUUID() };
        setSaving(true);
        try {
            const result = await applyPlanningScenario(input, idempotency.current.key);
            toast.success(result.created_count + result.updated_count === 0
                ? 'As Metas já estavam iguais a este Cenário.'
                : `Metas de ${year} aplicadas a ${result.seller_count === 1 ? '1 Vendedor' : `${result.seller_count} Vendedores`}.`);
            onClose();
        } catch (failure) {
            toast.error(errorMessage(failure));
            setSaving(false);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Distribuir Metas</DialogTitle>
                    <DialogDescription>
                        Cenário {scenario.name}
                        {data && ` · meta mensal de ${formatCents(data.monthly_revenue_goal_cents)}`}
                    </DialogDescription>
                </DialogHeader>

                <label className="space-y-1 ds-type-metadata-emphasis text-muted-foreground">
                    Ano das Metas
                    <NativeSelect className="w-full ds-type-control" value={year} onChange={(event) => setYear(Number(event.target.value))}>
                        {[currentYear, currentYear + 1].map((option) => <option key={option} value={option}>{option}</option>)}
                    </NativeSelect>
                </label>

                {loadError ? (
                    <p role="alert" className="ds-type-body text-destructive-readable">{loadError}</p>
                ) : !data ? (
                    <LoadingSpinner />
                ) : (
                    <>
                        <ul className="max-h-64 space-y-2 overflow-y-auto">
                            {data.sellers.map((seller) => (
                                <li key={seller.seller_id} aria-label={seller.name}
                                    className="flex items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border p-3">
                                    <div className="min-w-0">
                                        <p className="truncate ds-type-record text-foreground">{seller.name}</p>
                                        <p className="ds-type-metadata text-muted-foreground">
                                            Mensal: {formatCents(seller.monthly_cents)} · Anual: {formatCents(seller.yearly_cents)}
                                        </p>
                                    </div>
                                    <label className="flex shrink-0 items-center gap-1 ds-type-metadata text-muted-foreground">
                                        <span className="sr-only">Peso de {seller.name} em porcentagem</span>
                                        <Input type="number" min={0} max={100} step={0.01} className="w-24 text-right"
                                            value={weights?.find((item) => item.seller_id === seller.seller_id)?.weight ?? seller.weight}
                                            onChange={(event) => changeWeight(seller.seller_id, event.target.value)} />
                                        %
                                    </label>
                                </li>
                            ))}
                        </ul>
                        <p className={`ds-type-metadata-emphasis ${data.weights_valid ? 'text-success-readable' : 'text-destructive-readable'}`}>
                            {data.weights_valid
                                ? `Soma dos pesos: ${data.total_weight_percent}%`
                                : `Soma: ${data.total_weight_percent}% — ajuste para 100%`}
                        </p>
                        <p className="ds-type-metadata text-muted-foreground">
                            Grava a Meta anual, as trimestrais e as mensais de {year} em reais para cada Vendedor ativo.
                            {data.overwritten_goal_count > 0 && ` ${data.overwritten_goal_count === 1
                                ? '1 Meta existente será substituída.'
                                : `${data.overwritten_goal_count} Metas existentes serão substituídas.`}`}
                        </p>
                    </>
                )}

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
                    <Button type="button" onClick={() => void apply()} disabled={saving || !upToDate || !data?.weights_valid}>
                        {saving ? 'Aplicando…' : 'Aplicar Metas'}
                    </Button>
                </DialogFooter>
                {weights && (
                    <Button type="button" variant="ghost" onClick={() => setWeights(null)} disabled={saving}>
                        Distribuição igual
                    </Button>
                )}
            </DialogContent>
        </Dialog>
    );
}
