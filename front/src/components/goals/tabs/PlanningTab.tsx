'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Scenario, UserGoalData } from '@/types/goal';
import { saveScenario, deleteScenario, applyScenarioToGoals } from '@/api-clients/goals';
import { FinancialSummaryCard } from '../FinancialSummaryCard';
import { DistributionModal } from '../DistributionModal';
import { PlanningScenarioToolbar } from '../planning/PlanningScenarioToolbar';
import { PlanningGoalsAccordion } from '../planning/PlanningGoalsAccordion';
import { PlanningStaffAccordion } from '../planning/PlanningStaffAccordion';
import { PlanningCostsAccordion } from '../planning/PlanningCostsAccordion';
import { PlanningChartsCard } from '../planning/PlanningChartsCard';
import { PlanningScenariosModal } from '../planning/PlanningScenariosModal';
import { ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import {
    DEFAULT_FIXED_COSTS,
    DEFAULT_QUARTERLY_PERCENTAGES,
    DEFAULT_STAFF,
    DEFAULT_VARIABLE_COSTS,
    calculateComparisonData,
    calculatePlanningMetrics,
    hydrateScenarioIntoPlanningState,
    type GoalMode,
    type PlanningCostItem,
    type PlanningStaffItem,
    type QuarterlyPercentages,
} from '@/utils/planningCalculations';

interface PlanningTabProps {
    scenarios: Scenario[];
    currentUserId: string;
    users: UserGoalData[];
}

const PLANNING_ARIA_LABELS = {
    monthlyGoal: 'Meta financeira mensal do cenário',
    avgTicket: 'Ticket médio da venda',
    conversionRate: 'Conversão de oportunidades em porcentagem',
    quarterPrefix: 'Meta sazonal do trimestre',
    payrollTax: 'Encargos da folha em porcentagem',
    scenarioName: 'Nome do cenário financeiro',
} as const;

export function PlanningTab({ scenarios, currentUserId, users }: PlanningTabProps) {
    const router = useRouter();
    const [distributionModal, setDistributionModal] = useState<{ isOpen: boolean; scenario: Scenario | null }>({
        isOpen: false,
        scenario: null,
    });

    const [staff, setStaff] = useState<PlanningStaffItem[]>(DEFAULT_STAFF);
    const [payrollTax, setPayrollTax] = useState<number>(70);
    const [fixedCostItems, setFixedCostItems] = useState<PlanningCostItem[]>(DEFAULT_FIXED_COSTS);
    const [variableCostItems, setVariableCostItems] = useState<PlanningCostItem[]>(DEFAULT_VARIABLE_COSTS);

    const [goalMode, setGoalMode] = useState<GoalMode>('revenue');
    const [goalValue, setGoalValue] = useState<number | string>(150000);
    const [desiredMargin, setDesiredMargin] = useState<number>(20);
    const [avgTicket, setAvgTicket] = useState<number | string>(5000);
    const [conversionRate, setConversionRate] = useState<number | string>(15);

    const [scenarioName, setScenarioName] = useState('');
    const [qPct, setQPct] = useState<QuarterlyPercentages>(DEFAULT_QUARTERLY_PERCENTAGES);
    const [compareScenarioId, setCompareScenarioId] = useState<string | null>(null);

    const [expandedSection, setExpandedSection] = useState<'goals' | 'staff' | 'costs'>('goals');
    const [activeChartTab, setActiveChartTab] = useState<'profitability' | 'seasonality'>('profitability');
    const [isScenarioModalOpen, setIsScenarioModalOpen] = useState(false);

    const comparisonData = useMemo(
        () => calculateComparisonData(scenarios, compareScenarioId),
        [compareScenarioId, scenarios],
    );

    const metrics = useMemo(
        () =>
            calculatePlanningMetrics({
                staff,
                payrollTax,
                fixedCostItems,
                variableCostItems,
                goalMode,
                goalValue,
                avgTicket,
                conversionRate,
            }),
        [staff, payrollTax, fixedCostItems, variableCostItems, goalMode, goalValue, avgTicket, conversionRate],
    );

    const handleAddStaff = () => {
        setStaff([...staff, { id: Date.now().toString(), role: 'Novo Cargo', salary: 0, count: 1, rampUp: 0 }]);
    };

    const handleRemoveStaff = (id: string) => {
        setStaff(staff.filter((s) => s.id !== id));
    };

    const handleUpdateStaff = <K extends keyof PlanningStaffItem>(
        id: string,
        field: K,
        value: PlanningStaffItem[K],
    ) => {
        setStaff(staff.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
    };

    const handleSave = async () => {
        if (!scenarioName.trim()) return toast.error('Digite um nome para o cenário.');

        const result = await saveScenario({
            name: scenarioName,
            fixed_costs: fixedCostItems,
            variable_costs: variableCostItems,
            desired_margin: desiredMargin,
            headcount: metrics.totalHeadcount,
            staff: staff.map(({ role, salary, count, rampUp }) => ({ role, salary, count, rampUp })),
            quarterly_percentages: qPct,
            payroll_tax: payrollTax,
            revenue_goal: metrics.monthlyRevenueGoal,
            input_goal_value: Number(goalValue),
            goal_mode: goalMode,
            user_id: currentUserId,
        });

        if (result.success) {
            setScenarioName('');
            toast.success('Cenário salvo com sucesso!');
            router.refresh();
        } else {
            toast.error('Erro ao salvar: ' + result.error);
        }
    };

    const handleLoadScenario = (scenarioId: string) => {
        const scenario = scenarios.find((i) => i.id === scenarioId);
        if (!scenario) return;
        const hydrated = hydrateScenarioIntoPlanningState(scenario);
        setFixedCostItems(hydrated.fixedCostItems);
        setVariableCostItems(hydrated.variableCostItems);
        setDesiredMargin(hydrated.desiredMargin);
        setStaff(hydrated.staff);
        if (hydrated.payrollTax !== undefined) setPayrollTax(hydrated.payrollTax);
        if (hydrated.goalMode !== undefined) setGoalMode(hydrated.goalMode);
        if (hydrated.goalValue !== undefined) setGoalValue(hydrated.goalValue);
        setQPct(hydrated.qPct);
        toast.success(`Cenário "${scenario.name}" carregado!`);
    };

    const handleDeleteScenario = async (scenarioId: string) => {
        const result = await deleteScenario(scenarioId);
        if (result.success) {
            router.refresh();
        } else {
            toast.error(result.error || 'Erro ao excluir cenário.');
        }
    };

    const handleConfirmDistribution = async (weights: { user_id: string; weight: number }[]) => {
        if (!distributionModal.scenario) return;
        setDistributionModal({ isOpen: false, scenario: null });
        const toastId = toast.loading('Aplicando metas...');
        try {
            const result = await applyScenarioToGoals(distributionModal.scenario.id, weights);
            if (result.success) {
                toast.success('Metas distribuídas com sucesso!', { id: toastId });
                router.refresh();
            } else {
                toast.error('Erro: ' + result.error, { id: toastId });
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Erro desconhecido';
            toast.error('Erro inesperado: ' + message, { id: toastId });
        }
    };

    return (
        <div className="grid grid-cols-12 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <DistributionModal
                isOpen={distributionModal.isOpen}
                onClose={() => setDistributionModal({ isOpen: false, scenario: null })}
                onConfirm={handleConfirmDistribution}
                users={users}
                revenueGoal={distributionModal.scenario?.revenue_goal ?? 0}
                scenarioName={distributionModal.scenario?.name ?? ''}
            />

            {/* --- TOP ACTIONS BAR: full grid row before the 5/7 split --- */}
            <div className="col-span-12 min-w-0">
                <PlanningScenarioToolbar
                    scenariosCount={scenarios.length}
                    onOpenScenarios={() => setIsScenarioModalOpen(true)}
                />
            </div>

            {/* --- LEFT COLUMN: INPUTS (Accordion Style) --- */}
            <div className="col-span-12 lg:col-span-5 space-y-4">
                <PlanningGoalsAccordion
                    isExpanded={expandedSection === 'goals'}
                    onExpand={() => setExpandedSection('goals')}
                    goalMode={goalMode}
                    onGoalModeChange={setGoalMode}
                    goalValue={goalValue}
                    onGoalValueChange={setGoalValue}
                    avgTicket={avgTicket}
                    onAvgTicketChange={setAvgTicket}
                    conversionRate={conversionRate}
                    onConversionRateChange={setConversionRate}
                    qPct={qPct}
                    onQPctChange={setQPct}
                    labels={PLANNING_ARIA_LABELS}
                />

                <PlanningStaffAccordion
                    isExpanded={expandedSection === 'staff'}
                    onExpand={() => setExpandedSection('staff')}
                    staff={staff}
                    payrollTax={payrollTax}
                    payrollTaxLabel={PLANNING_ARIA_LABELS.payrollTax}
                    totalPayrollWithTaxes={metrics.totalPayrollWithTaxes}
                    onPayrollTaxChange={setPayrollTax}
                    onAddStaff={handleAddStaff}
                    onRemoveStaff={handleRemoveStaff}
                    onUpdateStaff={handleUpdateStaff}
                />

                <PlanningCostsAccordion
                    isExpanded={expandedSection === 'costs'}
                    onExpand={() => setExpandedSection('costs')}
                    fixedCostItems={fixedCostItems}
                    variableCostItems={variableCostItems}
                    totalOpEx={metrics.totalOpEx}
                    totalVariablePercent={metrics.totalVariablePercent}
                    onFixedCostsChange={setFixedCostItems}
                    onVariableCostsChange={setVariableCostItems}
                />
            </div>

            {/* --- RIGHT COLUMN: RESULTS & CHARTS (Sticky Sidebar) --- */}
            <div className="col-span-12 lg:col-span-7 space-y-6 lg:sticky lg:top-20 lg:self-start">
                <FinancialSummaryCard
                    grossRevenue={metrics.grossRevenue}
                    rampUpLoss={metrics.monthlyRampUpLoss}
                    projectedGrossRevenue={metrics.projectedGrossRevenue}
                    variableCostsMatches={metrics.totalVariablePercent}
                    variableCostsValue={metrics.variableCostsValue}
                    grossMargin={metrics.grossMargin}
                    fixedCosts={metrics.effectiveFixedCosts}
                    netProfit={metrics.netProfit}
                    netMargin={metrics.netMargin}
                />

                <div className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-5 sm:p-6">
                    <h3 className="text-body-ui font-semibold text-primary ds-case-default tracking-normal mb-4">
                        Calculadora Reversa de Funil
                    </h3>
                    <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
                        <div className="text-center">
                            <p className="text-metric-ui font-semibold text-foreground">{metrics.requiredOpportunities}</p>
                            <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default mt-1">Oportunidades</p>
                        </div>
                        <ArrowRight className="hidden h-6 w-6 text-muted-foreground sm:block" />
                        <div className="text-center">
                            <p className="text-metric-ui font-semibold text-foreground">{Math.round(metrics.requiredDeals)}</p>
                            <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default mt-1">Fechamentos</p>
                        </div>
                        <ArrowRight className="hidden h-6 w-6 text-muted-foreground sm:block" />
                        <div className="text-center">
                            <p className="text-metric-ui font-semibold text-success-readable">
                                {metrics.monthlyRevenueGoal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact' })}
                            </p>
                            <p className="text-metadata-ui font-bold text-success-readable ds-case-default mt-1">Meta Alcançada</p>
                        </div>
                    </div>
                    <p className="text-metadata-ui text-center text-muted-foreground mt-4">
                        Baseado em um ticket médio de {avgTicket.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} e conversão de {conversionRate}%.
                    </p>
                </div>

                <PlanningChartsCard
                    activeChartTab={activeChartTab}
                    onChangeTab={setActiveChartTab}
                    effectiveFixedCosts={metrics.effectiveFixedCosts}
                    totalVariablePercent={metrics.totalVariablePercent}
                    monthlyRevenueGoal={metrics.monthlyRevenueGoal}
                    breakEvenPoint={metrics.breakEvenPoint}
                    comparison={comparisonData}
                    qPct={qPct}
                />

                {isScenarioModalOpen && (
                    <PlanningScenariosModal
                        scenarios={scenarios}
                        scenarioName={scenarioName}
                        scenarioNameLabel={PLANNING_ARIA_LABELS.scenarioName}
                        compareScenarioId={compareScenarioId}
                        onScenarioNameChange={setScenarioName}
                        onSave={handleSave}
                        onClose={() => setIsScenarioModalOpen(false)}
                        onLoadScenario={handleLoadScenario}
                        onDeleteScenario={handleDeleteScenario}
                        onToggleCompare={(id) => setCompareScenarioId(compareScenarioId === id ? null : id)}
                        onApplyToGoals={(scenario) => setDistributionModal({ isOpen: true, scenario })}
                    />
                )}
            </div>
        </div>
    );
}
