'use client';

import { ProfitabilityChart } from '../ProfitabilityChart';
import { SeasonalityChart } from '../SeasonalityChart';
import type { QuarterlyPercentages } from './planning-form';

interface PlanningChartsCardProps {
    activeChartTab: 'profitability' | 'seasonality';
    onChangeTab: (tab: 'profitability' | 'seasonality') => void;
    effectiveFixedCosts: number;
    totalVariablePercent: number;
    monthlyRevenueGoal: number;
    breakEvenPoint: number;
    comparison?: { name: string; fixedCosts: number; variableCostPercent: number; targetRevenue: number };
    qPct: QuarterlyPercentages;
}

export function PlanningChartsCard({
    activeChartTab,
    onChangeTab,
    effectiveFixedCosts,
    totalVariablePercent,
    monthlyRevenueGoal,
    breakEvenPoint,
    comparison,
    qPct,
}: PlanningChartsCardProps) {
    return (
        <div className="bg-card p-4 rounded-[var(--radius-panel)] border border-border shadow-control-ui">
            <div className="flex bg-muted/40 p-1 rounded-[var(--radius-panel)] border border-border mb-6 h-12 items-center">
                <button
                    type="button"
                    aria-pressed={activeChartTab === 'profitability'}
                    onClick={() => onChangeTab('profitability')}
                    className={`flex-1 text-metadata-ui font-semibold ds-case-default tracking-normal py-2 rounded-[var(--radius-panel)] transition-all h-full flex items-center justify-center ${activeChartTab === 'profitability' ? 'bg-primary text-primary-foreground shadow-overlay-ui shadow-primary/20' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    Ponto de Equilíbrio (P&amp;L)
                </button>
                <button
                    type="button"
                    aria-pressed={activeChartTab === 'seasonality'}
                    onClick={() => onChangeTab('seasonality')}
                    className={`flex-1 text-metadata-ui font-semibold ds-case-default tracking-normal py-2 rounded-[var(--radius-panel)] transition-all h-full flex items-center justify-center ${activeChartTab === 'seasonality' ? 'bg-primary text-primary-foreground shadow-overlay-ui shadow-primary/20' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    Curva de Sazonalidade
                </button>
            </div>

            <div className="animate-in fade-in duration-300 min-h-[300px]">
                {activeChartTab === 'profitability' ? (
                    <ProfitabilityChart
                        fixedCosts={effectiveFixedCosts * 12}
                        variableCostPercent={totalVariablePercent}
                        targetRevenue={monthlyRevenueGoal * 12}
                        breakEvenPoint={breakEvenPoint * 12}
                        comparison={comparison}
                    />
                ) : (
                    <div className="h-[300px] w-full">
                        <SeasonalityChart
                            yearlyRevenueGoal={monthlyRevenueGoal * 12}
                            qPct={qPct}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
