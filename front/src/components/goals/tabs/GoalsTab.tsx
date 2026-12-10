'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { GoalSeller, SellerGoal, SellerGoalCreate } from '@crm/back/contracts/seller-goals';
import {
    createSellerGoal,
    deleteSellerGoal,
    listGoalSellers,
    listSellerGoals,
    updateSellerGoal,
} from '@/api-clients/seller-goals';
import { usePermissions } from '@/hooks/usePermissions';
import { FilterBar, FilterControls, FilterSelect } from '@/components/layout/FilterBar';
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
    const [data, setData] = useState<{ key: string; goals: SellerGoal[]; sellers: GoalSeller[] } | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [savingSellerId, setSavingSellerId] = useState<string | null>(null);
    const [resets, setResets] = useState<Record<string, number>>({});
    const latestRequest = useRef(0);
    const dataKey = `${year}:${currency}`;
    const period = PERIODS.find((option) => periodKey(option) === selectedPeriod) ?? PERIODS[0];

    const load = useCallback(async () => {
        const request = ++latestRequest.current;
        setLoadError(null);
        try {
            const [goals, sellers] = await Promise.all([
                listSellerGoals({ year, currency }),
                canManage ? listGoalSellers() : Promise.resolve([]),
            ]);
            if (request === latestRequest.current) setData({ key: `${year}:${currency}`, goals, sellers });
        } catch (error) {
            if (request !== latestRequest.current) return;
            setData(null);
            setLoadError(errorMessage(error));
        }
    }, [year, currency, canManage]);

    useEffect(() => {
        void load();
    }, [load]);

    const replaceGoals = (update: (goals: SellerGoal[]) => SellerGoal[]) =>
        setData((current) => current && { ...current, goals: update(current.goals) });

    const save = async (sellerId: string, goal: SellerGoal | undefined, cents: number) => {
        setSavingSellerId(sellerId);
        try {
            const saved = goal
                ? await updateSellerGoal(goal.id, { target_cents: cents, revision: goal.revision })
                : await createSellerGoal({
                    seller_id: sellerId, year, period: period.period, period_number: period.period_number,
                    currency, target_cents: cents,
                });
            replaceGoals((goals) => [...goals.filter((item) => item.id !== saved.id), saved]);
            toast.success('Meta salva.');
        } catch (error) {
            toast.error(errorMessage(error));
            // Descarta o valor digitado: a tela volta a mostrar o que está gravado no servidor.
            setResets((current) => ({ ...current, [sellerId]: (current[sellerId] ?? 0) + 1 }));
            await load();
        } finally {
            setSavingSellerId(null);
        }
    };

    const remove = async (goal: SellerGoal) => {
        if (!confirm(`Excluir a meta de ${goal.seller_name} neste período?`)) return;
        try {
            await deleteSellerGoal(goal.id, goal.revision);
            replaceGoals((goals) => goals.filter((item) => item.id !== goal.id));
            toast.success('Meta excluída.');
        } catch (error) {
            toast.error(errorMessage(error));
            await load();
        }
    };

    const periodGoals = (data?.goals ?? []).filter((goal) => goal.year === year && goal.currency === currency
        && periodKey(goal) === selectedPeriod);
    const goalBySeller = new Map(periodGoals.map((goal) => [goal.seller_id, goal]));
    // O Admin vê todo Vendedor ativo, além de metas antigas de quem já saiu da lista.
    const sellers: GoalSeller[] = canManage
        ? [
            ...(data?.sellers ?? []),
            ...periodGoals
                .filter((goal) => !data?.sellers.some((seller) => seller.id === goal.seller_id))
                .map((goal) => ({ id: goal.seller_id, name: goal.seller_name })),
        ]
        : periodGoals.map((goal) => ({ id: goal.seller_id, name: goal.seller_name }));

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

            <p className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3 ds-type-metadata text-muted-foreground">
                Realizado e progresso estão indisponíveis: eles voltam quando Oportunidades e Pedidos forem portados.
            </p>

            {loadError ? (
                <div className="flex flex-col items-start gap-2">
                    <p role="alert" className="ds-type-body text-destructive-readable">{loadError}</p>
                    <Button type="button" variant="outline" onClick={() => void load()}>Tentar novamente</Button>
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
                                                        {goal && formatCents(goal.target_cents, goal.currency)}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-3 py-2.5 text-center ds-type-metadata text-muted-foreground">Indisponível</td>
                                        <td className="px-3 py-2.5 text-center ds-type-metadata text-muted-foreground">Indisponível</td>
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
