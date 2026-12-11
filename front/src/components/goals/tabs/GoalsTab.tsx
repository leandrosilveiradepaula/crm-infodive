'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Target, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { GoalSeller, SellerGoal, SellerGoalCreate, SellerGoalsSummary, SellerGoalWithProgress } from '@crm/back/contracts/seller-goals';
import {
    createSellerGoal,
    deleteSellerGoal,
    getSellerGoalsSummary,
    listGoalSellers,
    listSellerGoals,
    updateSellerGoal,
} from '@/api-clients/seller-goals';
import { usePermissions } from '@/hooks/usePermissions';
import { FilterBar, FilterControls, FilterSelect } from '@/components/layout/FilterBar';
import { StatsGrid } from '@/components/layout/StatsGrid';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';

type Currency = SellerGoal['currency'];
type Period = Pick<SellerGoalCreate, 'period' | 'period_number'>;

const MONTHS = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const PERIODS: (Period & { label: string })[] = [
    { label: 'Ano completo', period: 'year', period_number: 1 },
    ...[1, 2, 3, 4].map((number) => ({ label: `${number}º trimestre`, period: 'quarter' as const, period_number: number })),
    ...MONTHS.map((label, index) => ({ label, period: 'month' as const, period_number: index + 1 })),
];
const periodKey = ({ period, period_number }: Period) => `${period}:${period_number}`;

const formatCents = (cents: number, currency: Currency) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(cents / 100);

const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });

const errorMessage = (error: unknown) =>
    error instanceof Error && error.message ? error.message : 'Não foi possível concluir. Tente novamente.';

export function GoalsTab() {
    const { can } = usePermissions();
    if (!can('goals:read')) {
        return <p role="alert" className="ds-type-body text-destructive-readable">Sem permissão para visualizar Metas.</p>;
    }
    return <GoalsWorkspace />;
}

function GoalsWorkspace() {
    const { can } = usePermissions();
    const canManage = can('goals:create');
    const canDelete = can('goals:delete');

    const [year, setYear] = useState(() => new Date().getFullYear());
    const [currency, setCurrency] = useState<Currency>('BRL');
    const [selectedPeriod, setSelectedPeriod] = useState(periodKey(PERIODS[0]));
    const [data, setData] = useState<{
        key: string; goals: SellerGoalWithProgress[]; summary: SellerGoalsSummary; sellers: GoalSeller[];
    } | null>(null);
    const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
    const [savingSellerId, setSavingSellerId] = useState<string | null>(null);
    const [resets, setResets] = useState<Record<string, number>>({});
    const latestRequest = useRef(0);
    const dataKey = `${year}:${currency}`;
    const period = PERIODS.find((option) => periodKey(option) === selectedPeriod) ?? PERIODS[0];

    const load = useCallback(() => {
        const request = ++latestRequest.current;
        const key = `${year}:${currency}`;
        return Promise.all([
            listSellerGoals({ year, currency }),
            getSellerGoalsSummary({ year, currency }),
            canManage ? listGoalSellers() : Promise.resolve([]),
        ]).then(([goals, summary, sellers]) => {
            if (request !== latestRequest.current) return;
            setLoadError(null);
            setData({ key, goals, summary, sellers });
        }, (error: unknown) => {
            if (request !== latestRequest.current) return;
            setData(null);
            setLoadError({ key, message: errorMessage(error) });
        });
    }, [year, currency, canManage]);

    useEffect(() => {
        void load();
    }, [load]);

    const save = async (sellerId: string, goal: SellerGoal | undefined, cents: number) => {
        setSavingSellerId(sellerId);
        try {
            if (goal) {
                await updateSellerGoal(goal.id, { target_cents: cents, revision: goal.revision });
            } else {
                await createSellerGoal({
                    seller_id: sellerId, year, period: period.period, period_number: period.period_number,
                    currency, target_cents: cents,
                });
            }
            toast.success('Meta salva.');
        } catch (error) {
            toast.error(errorMessage(error));
            // Descarta o valor digitado: a tela volta a mostrar o que está gravado no servidor.
            setResets((current) => ({ ...current, [sellerId]: (current[sellerId] ?? 0) + 1 }));
        }
        // Total e aviso dos trimestres são calculados no servidor.
        await load();
        setSavingSellerId(null);
    };

    const remove = async (goal: SellerGoal) => {
        if (!confirm(`Excluir a meta de ${goal.seller_name} neste período?`)) return;
        try {
            await deleteSellerGoal(goal.id, goal.revision);
            toast.success('Meta excluída.');
        } catch (error) {
            toast.error(errorMessage(error));
        }
        await load();
    };

    const periodGoals = (data?.goals ?? []).filter((goal) => goal.year === year && goal.currency === currency
        && periodKey(goal) === selectedPeriod);
    const goalBySeller = new Map(periodGoals.map((goal) => [goal.seller_id, goal]));
    const total = data?.summary.totals.find((item) => periodKey(item) === selectedPeriod);
    const mismatchBySeller = new Map(period.period === 'year'
        ? data?.summary.annual_mismatches.map((item) => [item.seller_id, item.difference_cents])
        : []);
    // O Admin vê todo Vendedor ativo. Quem tem meta no período ou aviso aparece mesmo fora dessa lista.
    const sellerNames = new Map((canManage ? data?.sellers ?? [] : []).map((seller) => [seller.id, seller.name]));
    for (const goal of [...periodGoals, ...(data?.goals ?? []).filter((item) => mismatchBySeller.has(item.seller_id))]) {
        if (!sellerNames.has(goal.seller_id)) sellerNames.set(goal.seller_id, goal.seller_name);
    }
    const sellers: GoalSeller[] = [...sellerNames].map(([id, name]) => ({ id, name }));

    return (
        <div className="space-y-4">
            <div>
                <h2 className="ds-type-section-title text-foreground">Visão Geral de Metas</h2>
                <p className="ds-type-metadata text-muted-foreground mt-1">
                    {canManage ? 'Defina a meta de cada Vendedor por período.' : 'Suas metas por período.'}
                </p>
            </div>

            <FilterBar>
                <FilterControls>
                    <FilterSelect aria-label="Ano" value={year} onChange={(event) => setYear(Number(event.target.value))}>
                        {[year - 1, year, year + 1].map((option) => <option key={option} value={option}>{option}</option>)}
                    </FilterSelect>
                    <FilterSelect aria-label="Período" value={selectedPeriod} onChange={(event) => setSelectedPeriod(event.target.value)}>
                        {PERIODS.map((option) => <option key={periodKey(option)} value={periodKey(option)}>{option.label}</option>)}
                    </FilterSelect>
                    <FilterSelect aria-label="Moeda" value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
                        <option value="BRL">Real (BRL)</option>
                        <option value="USD">Dólar (USD)</option>
                    </FilterSelect>
                </FilterControls>
            </FilterBar>

            {data?.key === dataKey && total && (
                <StatsGrid label="Resumo das metas" items={[{
                    label: `Meta total (${period.label})`,
                    value: formatCents(total.target_cents, currency),
                    description: total.seller_count === 1 ? '1 Vendedor com meta' : `${total.seller_count} Vendedores com meta`,
                    icon: Target,
                    tone: 'primary',
                }]} />
            )}

            {loadError?.key === dataKey ? (
                <div className="flex flex-col items-start gap-2">
                    <p role="alert" className="ds-type-body text-destructive-readable">{loadError.message}</p>
                    <Button type="button" variant="outline" onClick={() => {
                        setLoadError(null);
                        void load();
                    }}>Tentar novamente</Button>
                </div>
            ) : data?.key !== dataKey ? (
                <LoadingSpinner />
            ) : sellers.length === 0 ? (
                <p className="ds-type-body text-muted-foreground">
                    {canManage ? 'Nenhum Vendedor ativo para receber metas.' : 'Nenhuma meta definida para este período.'}
                </p>
            ) : (
                <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-card">
                    <table className="w-full">
                        <thead className="border-b border-border bg-surface-raised">
                            <tr className="ds-type-metadata-emphasis text-muted-foreground">
                                <th scope="col" className="px-4 py-3 text-left">Vendedor</th>
                                <th scope="col" className="px-3 py-3 text-right">Meta</th>
                                <th scope="col" className="px-3 py-3 text-center">Realizado</th>
                                <th scope="col" className="px-3 py-3 text-center">Progresso</th>
                                {canDelete && <th scope="col" className="px-3 py-3"><span className="sr-only">Ações</span></th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {sellers.map((seller) => {
                                const goal = goalBySeller.get(seller.id);
                                const difference = mismatchBySeller.get(seller.id);
                                return (
                                    <tr key={seller.id}>
                                        <th scope="row" className="px-4 py-2.5 text-left ds-type-record text-foreground">{seller.name}</th>
                                        <td className="px-3 py-2.5">
                                            <div className="flex justify-end">
                                                {canManage ? (
                                                    <GoalAmountInput
                                                        key={`${seller.id}:${dataKey}:${selectedPeriod}:${goal?.id}:${goal?.revision}:${resets[seller.id] ?? 0}`}
                                                        label={`Meta de ${seller.name}`}
                                                        currency={currency}
                                                        cents={goal?.target_cents}
                                                        disabled={savingSellerId === seller.id}
                                                        onSave={(cents) => void save(seller.id, goal, cents)}
                                                    />
                                                ) : (
                                                    <span className="ds-type-record text-foreground tabular-nums">
                                                        {goal ? formatCents(goal.target_cents, goal.currency) : 'Sem meta'}
                                                    </span>
                                                )}
                                            </div>
                                            {difference !== undefined && (
                                                <p className="mt-1 text-right ds-type-metadata-emphasis text-destructive-readable">
                                                    {difference > 0 ? 'Faltam' : 'Sobram'} {formatCents(Math.abs(difference), currency)} nos trimestres
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-center ds-type-record tabular-nums">
                                            {goal ? formatCents(goal.achieved_cents, goal.currency) : '—'}
                                        </td>
                                        <td className="px-3 py-2.5 text-center ds-type-record tabular-nums">
                                            {goal && (goal.progress_percent === null ? 'Indisponível' : percent.format(goal.progress_percent / 100))}
                                            {!goal && '—'}
                                        </td>
                                        {canDelete && (
                                            <td className="px-3 py-2.5 text-right">
                                                <RowActionsMenu
                                                    label={`Ações da meta de ${seller.name}`}
                                                    actions={[goal && {
                                                        label: 'Excluir meta', icon: Trash2, destructive: true,
                                                        onAction: () => void remove(goal),
                                                    }]}
                                                />
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

function GoalAmountInput({ label, currency, cents, disabled, onSave }: {
    label: string;
    currency: Currency;
    cents: number | undefined;
    disabled: boolean;
    onSave: (cents: number) => void;
}) {
    const [amount, setAmount] = useState(cents === undefined ? undefined : cents / 100);
    return (
        <ThemeCurrencyInput
            aria-label={label}
            currency={currency === 'USD' ? 'US$' : 'R$'}
            placeholder="Sem meta"
            className="w-44 pl-12 tabular-nums"
            disabled={disabled}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
            onBlur={() => {
                if (amount === undefined) return;
                const next = Math.round(amount * 100);
                if (next !== (cents ?? 0)) onSave(next);
            }}
            onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
            }}
        />
    );
}
