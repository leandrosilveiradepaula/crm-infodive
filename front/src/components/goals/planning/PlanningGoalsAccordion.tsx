'use client';

import { ChevronDown, ChevronUp, Target } from 'lucide-react';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';
import type { GoalMode, QuarterlyPercentages } from './planning-form';

export interface PlanningGoalsLabels {
    monthlyGoal: string;
    avgTicket: string;
    conversionRate: string;
    quarterPrefix: string;
}

interface PlanningGoalsAccordionProps {
    isExpanded: boolean;
    onExpand: () => void;
    goalMode: GoalMode;
    onGoalModeChange: (mode: GoalMode) => void;
    goalValue: number | string;
    onGoalValueChange: (value: number | string) => void;
    avgTicket: number | string;
    onAvgTicketChange: (value: number | string) => void;
    conversionRate: number | string;
    onConversionRateChange: (value: number | string) => void;
    qPct: QuarterlyPercentages;
    onQPctChange: (qPct: QuarterlyPercentages) => void;
    /** Sum computed by the server; absent until the first calculation arrives. */
    quarterlySum: number | undefined;
    labels: PlanningGoalsLabels;
}

const QUARTERS = [
    { key: 'q1', num: '1', range: 'Jan-Mar' },
    { key: 'q2', num: '2', range: 'Abr-Jun' },
    { key: 'q3', num: '3', range: 'Jul-Set' },
    { key: 'q4', num: '4', range: 'Out-Dez' },
] as const;

export function PlanningGoalsAccordion({
    isExpanded,
    onExpand,
    goalMode,
    onGoalModeChange,
    goalValue,
    onGoalValueChange,
    avgTicket,
    onAvgTicketChange,
    conversionRate,
    onConversionRateChange,
    qPct,
    onQPctChange,
    quarterlySum,
    labels,
}: PlanningGoalsAccordionProps) {
    return (
        <div className="bg-card rounded-[var(--radius-panel)] border border-border shadow-control-ui overflow-hidden">
            <button
                type="button"
                aria-expanded={isExpanded}
                onClick={onExpand}
                className={`w-full flex justify-between items-center px-6 py-4 focus:outline-none transition-colors ${isExpanded ? 'bg-muted/10' : 'hover:bg-muted/30'}`}
            >
                <h3 className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal flex items-center gap-2.5">
                    <Target className="h-4 w-4 text-primary opacity-80" />
                    1. Metas e Sazonalidade
                </h3>
                {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground/50" /> : <ChevronDown className="h-4 w-4 text-muted-foreground/50" />}
            </button>

            {isExpanded && (
                <div className="p-6 pt-2 border-t border-border/50 space-y-6 animate-in slide-in-from-top-2 duration-300">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="col-span-2 min-w-0">
                            <label className="text-metadata-ui font-semibold ds-case-default text-muted-foreground tracking-normal block mb-2 px-1">
                                Definir Meta Por:
                            </label>
                            <div className="flex min-w-0 flex-wrap gap-1 rounded-[var(--radius-panel)] border border-border bg-muted/30 p-1 sm:flex-nowrap">
                                <button
                                    type="button"
                                    aria-pressed={goalMode === 'revenue'}
                                    onClick={() => onGoalModeChange('revenue')}
                                    className={`flex-1 text-metadata-ui font-semibold ds-case-default tracking-normal py-2 rounded-[var(--radius-panel)] transition-all h-full flex items-center justify-center ${goalMode === 'revenue' ? 'bg-primary text-primary-foreground shadow-overlay-ui shadow-primary/20' : 'text-muted-foreground hover:text-foreground'}`}
                                >
                                    Faturamento
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={goalMode === 'profit_absolute'}
                                    onClick={() => onGoalModeChange('profit_absolute')}
                                    className={`flex-1 text-metadata-ui font-semibold ds-case-default tracking-normal py-2 rounded-[var(--radius-panel)] transition-all h-full flex items-center justify-center ${goalMode === 'profit_absolute' ? 'bg-primary text-primary-foreground shadow-overlay-ui shadow-primary/20' : 'text-muted-foreground hover:text-foreground'}`}
                                    title="Lucro Absoluto (R$)"
                                >
                                    Lucro (R$)
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={goalMode === 'profit_percent'}
                                    onClick={() => onGoalModeChange('profit_percent')}
                                    className={`flex-1 text-metadata-ui font-semibold ds-case-default tracking-normal py-2 rounded-[var(--radius-panel)] transition-all h-full flex items-center justify-center ${goalMode === 'profit_percent' ? 'bg-primary text-primary-foreground shadow-overlay-ui shadow-primary/20' : 'text-muted-foreground hover:text-foreground'}`}
                                    title="Margem de Lucro (%)"
                                >
                                    Margem (%)
                                </button>
                            </div>
                        </div>

                        <div className="col-span-2 min-w-0">
                            <label className="text-metadata-ui font-semibold ds-case-default text-muted-foreground tracking-normal block mb-2 px-1">
                                {goalMode === 'revenue' ? 'Meta Faturamento (Mensal)' : goalMode === 'profit_absolute' ? 'Lucro Desejado (Mensal)' : 'Margem Alvo'}
                            </label>
                            <div className="relative group">
                                {goalMode !== 'profit_percent' ? (
                                    <ThemeCurrencyInput
                                        aria-label={labels.monthlyGoal}
                                        className="w-full bg-muted/30 border border-border rounded-[var(--radius-panel)] text-body-ui font-semibold text-foreground focus:ring-1 focus:ring-primary outline-none h-11 pl-9 text-left transition-all"
                                        value={goalValue || 0}
                                        onChange={(e) => onGoalValueChange(e.target.value)}
                                    />
                                ) : (
                                    <>
                                        <input
                                            type="number"
                                            aria-label="Margem de lucro alvo em porcentagem"
                                            className="w-full bg-muted/30 border border-border rounded-[var(--radius-panel)] text-foreground focus:ring-1 focus:ring-primary outline-none px-4 h-11 transition-all text-center ds-type-control"
                                            value={goalValue}
                                            onChange={(e) => onGoalValueChange(e.target.value)}
                                        />
                                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-metadata-ui font-semibold text-muted-foreground ds-case-default opacity-50">%</span>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="col-span-1">
                            <label className="text-metadata-ui font-semibold ds-case-default text-muted-foreground tracking-normal block mb-2 px-1">Ticket Médio</label>
                            <ThemeCurrencyInput
                                aria-label={labels.avgTicket}
                                className="w-full bg-muted/30 border border-border rounded-[var(--radius-panel)] pl-9 pr-4 h-11 text-body-ui font-semibold text-foreground focus:ring-1 focus:ring-primary outline-none text-left transition-all"
                                value={avgTicket || 0}
                                onChange={(e) => onAvgTicketChange(e.target.value)}
                            />
                        </div>

                        <div className="col-span-1">
                            <label className="text-metadata-ui font-semibold ds-case-default text-muted-foreground tracking-normal block mb-2 px-1">Conversão (Conv.)</label>
                            <div className="relative group">
                                <input
                                    type="number"
                                    aria-label={labels.conversionRate}
                                    className="w-full bg-muted/30 border border-border rounded-[var(--radius-panel)] px-4 h-11 text-foreground focus:ring-1 focus:ring-primary outline-none transition-all text-center ds-type-control"
                                    value={conversionRate}
                                    onChange={(e) => onConversionRateChange(e.target.value)}
                                />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-metadata-ui font-semibold text-muted-foreground ds-case-default opacity-50">%</span>
                            </div>
                        </div>
                    </div>

                    <div className="pt-4 border-t border-border/50">
                        <h4 className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal mb-3 flex items-center gap-2">
                            Sazonalidade Trimestral (Distribuição de Metas)
                        </h4>
                        <div className="grid grid-cols-4 gap-2">
                            {QUARTERS.map((quarter) => (
                                <div key={quarter.key} className="space-y-1">
                                    <label className="text-metadata-ui ds-case-default font-bold text-muted-foreground block text-center">
                                        Q{quarter.num} <span className="hidden sm:inline">- {quarter.range}</span>
                                    </label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            aria-label={`${labels.quarterPrefix} Q${quarter.num} em porcentagem`}
                                            className="w-full bg-background border border-border rounded-[var(--radius-panel)] text-center focus:ring-1 focus:ring-primary outline-none py-1.5 ds-type-control"
                                            value={qPct[quarter.key]}
                                            onChange={(e) => onQPctChange({ ...qPct, [quarter.key]: Number(e.target.value) })}
                                            onFocus={(e) => e.target.select()}
                                        />
                                        <span className="absolute right-1 top-1/2 -translate-y-1/2 text-metadata-ui font-bold text-muted-foreground">%</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                        {quarterlySum !== undefined && quarterlySum !== 100 && (
                            <p className="text-metadata-ui font-bold text-destructive-readable mt-2 text-center bg-destructive-subtle py-1 rounded">
                                Pendente: A soma dos trimestres deve ser 100% (Atual: {quarterlySum}%)
                            </p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
