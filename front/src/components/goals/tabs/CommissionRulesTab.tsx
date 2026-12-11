'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { AccountClassification, CommissionCategory, CommissionRule } from '@crm/back/contracts/commission-rules';
import type { GoalSeller } from '@crm/back/contracts/seller-goals';
import { createCommissionRule, getCommissionRules, updateCommissionRule } from '@/api-clients/commission-rules';
import { listGoalSellers } from '@/api-clients/seller-goals';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { ThemeInput, ThemeLabel } from '@/components/ui/theme/ThemeComponents';

const CATEGORIES: { id: CommissionCategory; label: string }[] = [
    { id: 'hardware', label: 'Hardware' },
    { id: 'software', label: 'Software' },
    { id: 'services', label: 'Serviços' },
];
const CLASSIFICATIONS: { id: AccountClassification; label: string; field: string }[] = [
    { id: 'base', label: 'Cliente base', field: 'cliente base' },
    { id: 'new', label: 'Cliente novo', field: 'cliente novo' },
];

const errorMessage = (error: unknown) =>
    error instanceof Error && error.message ? error.message : 'Não foi possível concluir. Tente novamente.';

export function CommissionRulesTab() {
    const { can } = usePermissions();
    if (!can('commission_rules:read')) {
        return <p role="alert" className="ds-type-body text-destructive-readable">Sem permissão para visualizar as regras de comissão.</p>;
    }
    return <CommissionRulesWorkspace />;
}

function CommissionRulesWorkspace() {
    const { can } = usePermissions();
    const [data, setData] = useState<{ sellers: GoalSeller[]; rules: CommissionRule[] } | null>(null);
    const [error, setError] = useState('');
    const [sellerId, setSellerId] = useState('');
    // Remounts the inputs so they show what the server has after a refused change.
    const [version, setVersion] = useState(0);

    const load = useCallback(() => Promise.all([listGoalSellers(), getCommissionRules()]).then(
        ([sellers, rules]) => { setError(''); setData({ sellers, rules }); setVersion((current) => current + 1); },
        (failure: unknown) => setError(errorMessage(failure)),
    ), []);
    useEffect(() => { void load(); }, [load]);

    if (error) {
        return (
            <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>Tentar novamente</Button>
            </div>
        );
    }
    if (!data) return <LoadingSpinner />;

    const seller = data.sellers.find((entry) => entry.id === sellerId);
    const ruleFor = (category: CommissionCategory, classification: AccountClassification) => data.rules.find((rule) =>
        rule.seller_id === sellerId && rule.category === category && rule.account_classification === classification);

    const save = async (category: CommissionCategory, classification: AccountClassification, value: string) => {
        const rule = ruleFor(category, classification);
        const rateBps = Math.round(Number(value) * 100);
        if (value === '' || rateBps === (rule?.rate_bps ?? 0)) return;
        try {
            const saved = rule
                ? await updateCommissionRule(rule.id, { rate_bps: rateBps, revision: rule.revision })
                : await createCommissionRule({ seller_id: sellerId, category, account_classification: classification, rate_bps: rateBps });
            setData((current) => current && { ...current, rules: [...current.rules.filter((entry) => entry.id !== saved.id), saved] });
            toast.success('Regra gravada.');
        } catch (failure) {
            toast.error(errorMessage(failure));
            await load();
        }
    };

    return (
        <div data-qa-region="goals-commissions" className="flex min-w-0 flex-col gap-4 lg:flex-row">
            <div className="w-full min-w-0 space-y-2 lg:w-72 lg:shrink-0">
                <h3 className="ds-type-emphasis text-foreground">Vendedores</h3>
                {data.sellers.length === 0 && <p className="ds-type-body text-muted-foreground">Nenhum Vendedor ativo.</p>}
                {data.sellers.map((entry) => (
                    <Button key={entry.id} type="button" variant={entry.id === sellerId ? 'default' : 'outline'}
                        aria-pressed={entry.id === sellerId} className="w-full justify-start" onClick={() => setSellerId(entry.id)}>
                        {entry.name}
                    </Button>
                ))}
            </div>
            <div className="min-w-0 flex-1 space-y-4">
                {!seller ? (
                    <p className="ds-type-body text-muted-foreground">Selecione um Vendedor para configurar as regras de comissão.</p>
                ) : (
                    <>
                        <div>
                            <h3 className="ds-type-section-title text-foreground">Regras de {seller.name}</h3>
                            <p className="ds-type-metadata text-muted-foreground">
                                A alíquota incide sobre a margem líquida (margem menos 21%). Sem regra, vale a reserva de 2%.
                            </p>
                        </div>
                        {CATEGORIES.map((category) => (
                            <fieldset key={category.id} className="rounded-[var(--radius-panel)] border border-border bg-card p-4">
                                <legend className="ds-type-emphasis text-foreground">{category.label}</legend>
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    {CLASSIFICATIONS.map((classification) => {
                                        const rule = ruleFor(category.id, classification.id);
                                        const inputId = `rate-${category.id}-${classification.id}`;
                                        return (
                                            <div key={`${sellerId}-${classification.id}-${version}`}>
                                                <ThemeLabel htmlFor={inputId}>{classification.label} (%)</ThemeLabel>
                                                <ThemeInput id={inputId} type="number" min="0" max="100" step="0.01"
                                                    aria-label={`${category.label}: comissão de ${classification.field} em porcentagem`}
                                                    readOnly={!can('commission_rules:edit')}
                                                    defaultValue={rule ? rule.rate_bps / 100 : ''}
                                                    onBlur={(event) => {
                                                        if (can('commission_rules:edit')) void save(category.id, classification.id, event.target.value);
                                                    }} />
                                            </div>
                                        );
                                    })}
                                </div>
                            </fieldset>
                        ))}
                    </>
                )}
            </div>
        </div>
    );
}
