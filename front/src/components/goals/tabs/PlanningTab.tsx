'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import type { PlanningCalculation, PlanningScenario } from '@crm/back/contracts/planning';
import { calculatePlanning, createPlanningScenario, deletePlanningScenario, listPlanningScenarios } from '@/api-clients/planning';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { FinancialSummaryCard } from '../FinancialSummaryCard';
import { DistributionModal } from '../DistributionModal';
import { PlanningScenarioToolbar } from '../planning/PlanningScenarioToolbar';
import { PlanningGoalsAccordion } from '../planning/PlanningGoalsAccordion';
import { PlanningStaffAccordion } from '../planning/PlanningStaffAccordion';
import { PlanningCostsAccordion } from '../planning/PlanningCostsAccordion';
import { PlanningChartsCard } from '../planning/PlanningChartsCard';
import { PlanningScenariosModal } from '../planning/PlanningScenariosModal';
import { DEFAULT_PLANNING_FORM, fromPremises, toPremises, type PlanningForm, type PlanningStaffItem } from '../planning/planning-form';

const PLANNING_ARIA_LABELS = {
    monthlyGoal: 'Meta financeira mensal do cenário',
    avgTicket: 'Ticket médio da venda',
    conversionRate: 'Conversão de oportunidades em porcentagem',
    quarterPrefix: 'Meta sazonal do trimestre',
    payrollTax: 'Encargos da folha em porcentagem',
    scenarioName: 'Nome do cenário financeiro',
} as const;

const errorMessage = (error: unknown) =>
    error instanceof Error && error.message ? error.message : 'Não foi possível concluir. Tente novamente.';
const reais = (cents: number) => cents / 100;

export function PlanningTab() {
    const { can } = usePermissions();
    if (!can('planning:read')) {
        return <p role="alert" className="ds-type-body text-destructive-readable">Sem permissão para o Planejamento financeiro.</p>;
    }
    return <PlanningWorkspace />;
}

function PlanningWorkspace() {
    const [form, setForm] = useState<PlanningForm>(DEFAULT_PLANNING_FORM);
    const [scenarios, setScenarios] = useState<PlanningScenario[]>([]);
    const [calculation, setCalculation] = useState<PlanningCalculation | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [scenarioName, setScenarioName] = useState('');
    const [compareScenarioId, setCompareScenarioId] = useState<string | null>(null);
    const [applying, setApplying] = useState<PlanningScenario | null>(null);
    const [expandedSection, setExpandedSection] = useState<'goals' | 'staff' | 'costs'>('goals');
    const [activeChartTab, setActiveChartTab] = useState<'profitability' | 'seasonality'>('profitability');
    const [isScenarioModalOpen, setIsScenarioModalOpen] = useState(false);
    const latestCalculation = useRef(0);

    const set = <K extends keyof PlanningForm>(key: K) => (value: PlanningForm[K]) =>
        setForm((current) => ({ ...current, [key]: value }));

    const loadScenarios = useCallback(() => listPlanningScenarios().then(
        setScenarios,
        (failure: unknown) => { toast.error(errorMessage(failure)); },
    ), []);

    useEffect(() => {
        void loadScenarios();
    }, [loadScenarios]);

    useEffect(() => {
        const request = ++latestCalculation.current;
        // Waits for a pause in typing before asking the server for the projections.
        const timer = setTimeout(() => {
            calculatePlanning(toPremises(form), compareScenarioId).then((result) => {
                if (request !== latestCalculation.current) return;
                setError(null);
                setCalculation(result);
            }, (failure: unknown) => {
                if (request === latestCalculation.current) setError(errorMessage(failure));
            });
        }, 250);
        return () => clearTimeout(timer);
    }, [form, compareScenarioId, attempt]);

    const handleSave = async () => {
        if (!scenarioName.trim()) return void toast.error('Digite um nome para o cenário.');
        try {
            await createPlanningScenario({ name: scenarioName, premises: toPremises(form) });
            setScenarioName('');
            toast.success('Cenário salvo com sucesso!');
        } catch (failure) {
            toast.error(errorMessage(failure));
        }
        await loadScenarios();
    };

    const handleLoadScenario = (scenarioId: string) => {
        const scenario = scenarios.find((item) => item.id === scenarioId);
        if (!scenario) return;
        setForm(fromPremises(scenario.premises));
        toast.success(`Cenário "${scenario.name}" carregado!`);
    };

    const handleDeleteScenario = async (scenarioId: string) => {
        try {
            await deletePlanningScenario(scenarioId);
            if (compareScenarioId === scenarioId) setCompareScenarioId(null);
        } catch (failure) {
            toast.error(errorMessage(failure));
        }
        await loadScenarios();
    };

    const updateStaff = <K extends keyof PlanningStaffItem>(id: string, field: K, value: PlanningStaffItem[K]) =>
        set('staff')(form.staff.map((item) => (item.id === id ? { ...item, [field]: value } : item)));

    const metrics = calculation?.metrics;
    const comparison = calculation?.comparison;

    return (
        <div className="grid grid-cols-12 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {applying && <DistributionModal scenario={applying} onClose={() => setApplying(null)} />}

            {/* --- TOP ACTIONS BAR: full grid row before the 5/7 split --- */}
            <div className="col-span-12 min-w-0">
                <PlanningScenarioToolbar
                    scenariosCount={scenarios.length}
                    onOpenScenarios={() => setIsScenarioModalOpen(true)}
                />
            </div>

            {error && (
                <div className="col-span-12 flex flex-col items-start gap-2">
                    <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>
                    <Button type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</Button>
                </div>
            )}

            {/* --- LEFT COLUMN: INPUTS (Accordion Style) --- */}
            <div className="col-span-12 lg:col-span-5 space-y-4">
                <PlanningGoalsAccordion
                    isExpanded={expandedSection === 'goals'}
                    onExpand={() => setExpandedSection('goals')}
                    goalMode={form.goalMode}
                    onGoalModeChange={set('goalMode')}
                    goalValue={form.goalValue}
                    onGoalValueChange={set('goalValue')}
                    avgTicket={form.avgTicket}
                    onAvgTicketChange={set('avgTicket')}
                    conversionRate={form.conversionRate}
                    onConversionRateChange={set('conversionRate')}
                    qPct={form.qPct}
                    onQPctChange={set('qPct')}
                    quarterlySum={metrics?.quarterly_sum_percent}
                    labels={PLANNING_ARIA_LABELS}
                />

                <PlanningStaffAccordion
                    isExpanded={expandedSection === 'staff'}
                    onExpand={() => setExpandedSection('staff')}
                    staff={form.staff}
                    payrollTax={form.payrollTax}
                    payrollTaxLabel={PLANNING_ARIA_LABELS.payrollTax}
                    totalPayrollWithTaxes={reais(metrics?.total_payroll_with_taxes_cents ?? 0)}
                    onPayrollTaxChange={set('payrollTax')}
                    onAddStaff={() => set('staff')([...form.staff, { id: Date.now().toString(), role: 'Novo Cargo', salary: 0, count: 1, rampUp: 0 }])}
                    onRemoveStaff={(id) => set('staff')(form.staff.filter((item) => item.id !== id))}
                    onUpdateStaff={updateStaff}
                />

                <PlanningCostsAccordion
                    isExpanded={expandedSection === 'costs'}
                    onExpand={() => setExpandedSection('costs')}
                    fixedCostItems={form.fixedCostItems}
                    variableCostItems={form.variableCostItems}
                    totalOpEx={reais(metrics?.total_fixed_expenses_cents ?? 0)}
                    totalVariablePercent={metrics?.total_variable_percent ?? 0}
                    onFixedCostsChange={set('fixedCostItems')}
                    onVariableCostsChange={set('variableCostItems')}
                />
            </div>

            {/* --- RIGHT COLUMN: RESULTS & CHARTS (Sticky Sidebar) --- */}
            <div className="col-span-12 lg:col-span-7 space-y-6 lg:sticky lg:top-20 lg:self-start">
                {!metrics ? (
                    !error && <LoadingSpinner />
                ) : (
                    <>
                        <FinancialSummaryCard
                            grossRevenue={reais(metrics.gross_revenue_cents)}
                            rampUpLoss={reais(metrics.ramp_up_loss_cents)}
                            projectedGrossRevenue={reais(metrics.projected_gross_revenue_cents)}
                            variableCostsMatches={metrics.total_variable_percent}
                            variableCostsValue={reais(metrics.variable_costs_cents)}
                            grossMargin={reais(metrics.gross_margin_cents)}
                            fixedCosts={reais(metrics.effective_fixed_costs_cents)}
                            netProfit={reais(metrics.net_profit_cents)}
                            netMargin={metrics.net_margin_percent}
                        />

                        <div className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-5 sm:p-6">
                            <h3 className="text-body-ui font-semibold text-primary ds-case-default tracking-normal mb-4">
                                Calculadora Reversa de Funil
                            </h3>
                            <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
                                <div className="text-center">
                                    <p className="text-metric-ui font-semibold text-foreground">{metrics.required_opportunities}</p>
                                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default mt-1">Oportunidades</p>
                                </div>
                                <ArrowRight className="hidden h-6 w-6 text-muted-foreground sm:block" />
                                <div className="text-center">
                                    <p className="text-metric-ui font-semibold text-foreground">{metrics.required_deals}</p>
                                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default mt-1">Fechamentos</p>
                                </div>
                                <ArrowRight className="hidden h-6 w-6 text-muted-foreground sm:block" />
                                <div className="text-center">
                                    <p className="text-metric-ui font-semibold text-success-readable">
                                        {reais(metrics.monthly_revenue_goal_cents).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact' })}
                                    </p>
                                    <p className="text-metadata-ui font-bold text-success-readable ds-case-default mt-1">Meta Alcançada</p>
                                </div>
                            </div>
                            <p className="text-metadata-ui text-center text-muted-foreground mt-4">
                                Baseado em um ticket médio de {Number(form.avgTicket).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} e conversão de {form.conversionRate}%.
                            </p>
                        </div>

                        <PlanningChartsCard
                            activeChartTab={activeChartTab}
                            onChangeTab={setActiveChartTab}
                            effectiveFixedCosts={reais(metrics.effective_fixed_costs_cents)}
                            totalVariablePercent={metrics.total_variable_percent}
                            monthlyRevenueGoal={reais(metrics.monthly_revenue_goal_cents)}
                            breakEvenPoint={reais(metrics.break_even_cents)}
                            comparison={comparison ? {
                                name: comparison.name,
                                fixedCosts: reais(comparison.annual_fixed_costs_cents),
                                variableCostPercent: comparison.variable_percent,
                                targetRevenue: reais(comparison.annual_target_revenue_cents),
                            } : undefined}
                            qPct={form.qPct}
                        />
                    </>
                )}

                {isScenarioModalOpen && (
                    <PlanningScenariosModal
                        scenarios={scenarios}
                        scenarioName={scenarioName}
                        scenarioNameLabel={PLANNING_ARIA_LABELS.scenarioName}
                        compareScenarioId={compareScenarioId}
                        onScenarioNameChange={setScenarioName}
                        onSave={() => void handleSave()}
                        onClose={() => setIsScenarioModalOpen(false)}
                        onLoadScenario={handleLoadScenario}
                        onDeleteScenario={handleDeleteScenario}
                        onToggleCompare={(id) => setCompareScenarioId(compareScenarioId === id ? null : id)}
                        onApplyToGoals={setApplying}
                    />
                )}
            </div>
        </div>
    );
}
