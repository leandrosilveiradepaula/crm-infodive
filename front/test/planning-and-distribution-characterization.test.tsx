import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import planningFixture from '../../test/fixtures/characterization/commission/planning-calculations.cases.json';
import goalsDistributionFixture from '../../test/fixtures/characterization/commission/goals-distribution.cases.json';
import commissionFixture from '../../test/fixtures/characterization/commission/commission-calculation.cases.json';
import {
    DEFAULT_QUARTERLY_PERCENTAGES,
    calculateComparisonData,
    calculatePlanningMetrics,
    hydrateScenarioIntoPlanningState,
    sumQuarterlyPercentages,
    type PlanningMetricsInput,
} from '@/utils/planningCalculations';
import { DistributionModal } from '@/components/goals/DistributionModal';
import { computePipelineMetrics } from '@/app/(dashboard)/pipeline/pipelineHelpers';
import type { Scenario, UserGoalData } from '@/types/goal';
import type { Deal } from '@/types/deal';
import type { Profile } from '@/types/profile';

const SYNTHETIC_USERS: UserGoalData[] = goalsDistributionFixture.syntheticUsers.map((u) => ({
    user_id: u.user_id,
    name: u.name,
    avatar: u.avatar,
    monthly_goal: 0,
    yearly_goal: 0,
    quarterly_goals: { q1: 0, q2: 0, q3: 0, q4: 0 },
    commission_rules: {
        hardware: { base: 0, new: 0 },
        software: { base: 0, new: 0 },
        services: { base: 0, new: 0 },
    },
}));

function normalizeText(text: string | null | undefined): string {
    return (text ?? '').replace(/\s+/g, ' ').trim();
}

function formatExpectedCompactBrl(value: number): string {
    return normalizeText(
        new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL',
            notation: 'compact',
            maximumFractionDigits: 1,
        }).format(value),
    );
}

function recordFormattedCurrencyValues() {
    const formatDescriptor = Object.getOwnPropertyDescriptor(
        Intl.NumberFormat.prototype,
        'format',
    );
    const formattedValues: number[] = [];
    const spy = vi
        .spyOn(Intl.NumberFormat.prototype, 'format', 'get')
        .mockImplementation(function (this: Intl.NumberFormat) {
            const boundFormat = formatDescriptor?.get?.call(this) as (value: number) => string;
            return (value: number) => {
                formattedValues.push(value);
                return boundFormat(value);
            };
        });

    return {
        formattedValues,
        restore: () => spy.mockRestore(),
    };
}

describe('Story 1.3 characterization — Planning calculations (front)', () => {
    describe('calculatePlanningMetrics (frozen cases)', () => {
        it.each(planningFixture.calculatePlanningMetricsCases)(
            'case: $name',
            ({ input, expected }) => {
                const result = calculatePlanningMetrics(input as PlanningMetricsInput);

                for (const [key, expectedValue] of Object.entries(expected)) {
                    const actualValue = result[key as keyof typeof result];
                    expect(actualValue, `metric ${key}`).toBeCloseTo(expectedValue, 8);
                }
            },
        );
    });

    describe('sumQuarterlyPercentages (frozen cases)', () => {
        it.each(planningFixture.quarterlySumCases)('case: $name', ({ qPct, expected }) => {
            expect(sumQuarterlyPercentages(qPct)).toBe(expected);
        });
    });

    describe('calculateComparisonData (frozen cases)', () => {
        const scenario: Scenario = {
            id: planningFixture.comparisonScenario.id,
            organization_id: planningFixture.comparisonScenario.organization_id,
            user_id: planningFixture.comparisonScenario.user_id,
            name: planningFixture.comparisonScenario.name,
            fixed_costs: planningFixture.comparisonScenario.fixed_costs,
            variable_costs: planningFixture.comparisonScenario.variable_costs,
            desired_margin: planningFixture.comparisonScenario.desired_margin,
            headcount: planningFixture.comparisonScenario.headcount,
            staff: planningFixture.comparisonScenario.staff,
            quarterly_percentages: planningFixture.comparisonScenario.quarterly_percentages,
            revenue_goal: planningFixture.comparisonScenario.revenue_goal,
            created_at: planningFixture.comparisonScenario.created_at,
        };

        it('annualizes fixedCosts (with default 70% payroll tax) and targetRevenue for matched scenario', () => {
            expect(calculateComparisonData([scenario], scenario.id)).toEqual(
                planningFixture.comparisonScenario.expectedComparison,
            );
        });

        it('returns undefined when compareScenarioId is null or not found', () => {
            expect(calculateComparisonData([scenario], null)).toBeUndefined();
            expect(
                calculateComparisonData([scenario], 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
            ).toBeUndefined();
        });
    });

    describe('hydrateScenarioIntoPlanningState (frozen cases)', () => {
        it('hydrates full scenario preserving staff, quarterly percentages, and input_goal_value', () => {
            const fullScenario: Scenario = {
                id: 'eeeeeeee-1111-4111-8111-111111111111',
                organization_id: 'bbbbbbbb-1111-4111-8111-111111111111',
                user_id: 'cccccccc-1111-4111-8111-111111111111',
                name: 'Cenário Completo Sintético',
                fixed_costs: [{ id: '1', name: 'OpEx', value: 12000 }],
                variable_costs: [{ id: '1', name: 'Impostos', value: 14 }],
                desired_margin: 22,
                headcount: 3,
                staff: [{ role: 'Closer', salary: 6000, count: 3, rampUp: 2 }],
                quarterly_percentages: { q1: 15, q2: 25, q3: 30, q4: 30 },
                payroll_tax: 65,
                revenue_goal: 150000,
                input_goal_value: 25,
                goal_mode: 'profit_percent',
                created_at: '2026-01-12T00:00:00.000Z',
            };

            const hydrated = hydrateScenarioIntoPlanningState(fullScenario);
            expect(hydrated).toEqual({
                fixedCostItems: [{ id: '1', name: 'OpEx', value: 12000 }],
                variableCostItems: [{ id: '1', name: 'Impostos', value: 14 }],
                desiredMargin: 22,
                staff: [{ id: '0', role: 'Closer', salary: 6000, count: 3, rampUp: 2 }],
                payrollTax: 65,
                goalMode: 'profit_percent',
                goalValue: 25,
                qPct: { q1: 15, q2: 25, q3: 30, q4: 30 },
            });
        });

        it('hydrates legacy scenario without staff/input_goal_value/quarterly_percentages using fallbacks', () => {
            const legacyScenario = {
                ...planningFixture.legacyHydrationScenario,
                quarterly_percentages: undefined as unknown as Scenario['quarterly_percentages'],
            } as Scenario;

            const hydrated = hydrateScenarioIntoPlanningState(legacyScenario);
            expect(hydrated).toEqual({
                fixedCostItems: [{ id: '1', name: 'OpEx', value: 8000 }],
                variableCostItems: [{ id: '1', name: 'Impostos', value: 12 }],
                desiredMargin: 25,
                staff: [{ id: '1', role: 'Vendedores (Misto)', salary: 5000, count: 4, rampUp: 0 }],
                payrollTax: undefined,
                goalMode: undefined,
                goalValue: 90000,
                qPct: DEFAULT_QUARTERLY_PERCENTAGES,
            });
        });
    });
});

describe('Story 1.3 characterization — DistributionModal weight split & preview (front)', () => {
    const { revenueGoal, scenarioName, equalSplitThreeSellersExpected, customSplitThreeSellers } =
        goalsDistributionFixture.distributionModalCases;

    it('splits equally across 3 sellers with last seller absorbing remainder (33.33 / 33.33 / 33.34)', () => {
        const onConfirm = vi.fn();
        const onClose = vi.fn();
        const recorder = recordFormattedCurrencyValues();

        try {
            render(
                <DistributionModal
                    isOpen
                    onClose={onClose}
                    onConfirm={onConfirm}
                    users={SYNTHETIC_USERS}
                    revenueGoal={revenueGoal}
                    scenarioName={scenarioName}
                />,
            );
        } finally {
            recorder.restore();
        }

        const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
        expect(inputs.map((input) => Number(input.value))).toEqual(
            equalSplitThreeSellersExpected.map((item) => item.weight),
        );

        const expectedFormatted = [
            revenueGoal,
            ...equalSplitThreeSellersExpected.flatMap((item) => [item.monthly, item.yearly]),
        ];
        expect(recorder.formattedValues).toHaveLength(expectedFormatted.length);
        expectedFormatted.forEach((expectedValue, idx) => {
            expect(recorder.formattedValues[idx]).toBeCloseTo(expectedValue, 6);
        });

        const bodyText = normalizeText(document.body.textContent);
        for (const item of equalSplitThreeSellersExpected) {
            expect(bodyText).toContain(
                `Mensal: ${formatExpectedCompactBrl(item.monthly)} · Anual: ${formatExpectedCompactBrl(item.yearly)}`,
            );
        }

        expect(screen.getByText('Total da Distribuição Correto')).toBeInTheDocument();
        expect(screen.getByText('100%')).toBeInTheDocument();

        const confirmButton = screen.getByRole('button', { name: /Confirmar Distribuição/i });
        expect(confirmButton).toBeEnabled();
        fireEvent.click(confirmButton);

        expect(onConfirm).toHaveBeenCalledWith(
            equalSplitThreeSellersExpected.map(({ user_id, weight }) => ({ user_id, weight })),
        );
    });

    it('updates monthly and annual previews for custom weights (50 / 30 / 20) and resets on equal split', () => {
        const onConfirm = vi.fn();
        const recorder = recordFormattedCurrencyValues();

        try {
            render(
                <DistributionModal
                    isOpen
                    onClose={vi.fn()}
                    onConfirm={onConfirm}
                    users={SYNTHETIC_USERS}
                    revenueGoal={revenueGoal}
                    scenarioName={scenarioName}
                />,
            );

            const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
            customSplitThreeSellers.forEach((item, index) => {
                fireEvent.change(inputs[index], { target: { value: String(item.weight) } });
            });
        } finally {
            recorder.restore();
        }

        const expectedFinalRenderFormatted = [
            revenueGoal,
            ...customSplitThreeSellers.flatMap((item) => [item.monthly, item.yearly]),
        ];
        const finalRenderValues = recorder.formattedValues.slice(
            -expectedFinalRenderFormatted.length,
        );
        expect(finalRenderValues).toHaveLength(expectedFinalRenderFormatted.length);
        expectedFinalRenderFormatted.forEach((expectedValue, idx) => {
            expect(finalRenderValues[idx]).toBeCloseTo(expectedValue, 6);
        });

        const bodyText = normalizeText(document.body.textContent);
        for (const item of customSplitThreeSellers) {
            expect(bodyText).toContain(
                `Mensal: ${formatExpectedCompactBrl(item.monthly)} · Anual: ${formatExpectedCompactBrl(item.yearly)}`,
            );
        }

        fireEvent.click(screen.getByRole('button', { name: /Confirmar Distribuição/i }));
        expect(onConfirm).toHaveBeenCalledWith(
            customSplitThreeSellers.map(({ user_id, weight }) => ({ user_id, weight })),
        );
    });

    it('resets custom weights back to equal split when clicking Distribuição Igual', () => {
        render(
            <DistributionModal
                isOpen
                onClose={vi.fn()}
                onConfirm={vi.fn()}
                users={SYNTHETIC_USERS}
                revenueGoal={revenueGoal}
                scenarioName={scenarioName}
            />,
        );

        const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
        fireEvent.change(inputs[0], { target: { value: '70' } });
        fireEvent.click(screen.getByRole('button', { name: /Distribuição Igual/i }));

        expect(inputs.map((input) => Number(input.value))).toEqual([33.33, 33.33, 33.34]);
    });

    it('tolerance-divergence-sum-99-8-rejected-by-front-0-1-threshold (back accepts under 0.5)', () => {
        const { weights, expectedTotalWeight, expectedConfirmDisabled } =
            goalsDistributionFixture.distributionModalCases.toleranceDivergenceFrontRejects;
        const onConfirm = vi.fn();

        render(
            <DistributionModal
                isOpen
                onClose={vi.fn()}
                onConfirm={onConfirm}
                users={SYNTHETIC_USERS.slice(0, 2)}
                revenueGoal={revenueGoal}
                scenarioName={scenarioName}
            />,
        );

        const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
        fireEvent.change(inputs[0], { target: { value: String(weights[0]) } });
        fireEvent.change(inputs[1], { target: { value: String(weights[1]) } });

        expect(
            screen.getByText(`Soma: ${expectedTotalWeight}% — Ajuste para 100%`),
        ).toBeInTheDocument();

        const confirmButton = screen.getByRole('button', { name: /Confirmar Distribuição/i });
        expect(confirmButton.hasAttribute('disabled')).toBe(expectedConfirmDisabled);
    });

    it('accepts weight sum 99.95% within front 0.1 tolerance', () => {
        const { weights, expectedConfirmDisabled } =
            goalsDistributionFixture.distributionModalCases.toleranceFrontAcceptsWithinPointOne;
        const onConfirm = vi.fn();

        render(
            <DistributionModal
                isOpen
                onClose={vi.fn()}
                onConfirm={onConfirm}
                users={SYNTHETIC_USERS.slice(0, 2)}
                revenueGoal={revenueGoal}
                scenarioName={scenarioName}
            />,
        );

        const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
        fireEvent.change(inputs[0], { target: { value: String(weights[0]) } });
        fireEvent.change(inputs[1], { target: { value: String(weights[1]) } });

        expect(screen.getByText('Total da Distribuição Correto')).toBeInTheDocument();
        const confirmButton = screen.getByRole('button', { name: /Confirmar Distribuição/i });
        expect(confirmButton.hasAttribute('disabled')).toBe(expectedConfirmDisabled);

        fireEvent.click(confirmButton);
        expect(onConfirm).toHaveBeenCalledWith([
            { user_id: SYNTHETIC_USERS[0].user_id, weight: weights[0] },
            { user_id: SYNTHETIC_USERS[1].user_id, weight: weights[1] },
        ]);
    });

    it('applies 100% directly for a single seller and shows empty state when no users exist', () => {
        const onConfirm = vi.fn();
        const { rerender } = render(
            <DistributionModal
                isOpen
                onClose={vi.fn()}
                onConfirm={onConfirm}
                users={SYNTHETIC_USERS.slice(0, 1)}
                revenueGoal={revenueGoal}
                scenarioName={scenarioName}
            />,
        );

        expect(screen.getByText('Receberá 100% da meta')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Aplicar Meta' }));
        expect(onConfirm).toHaveBeenCalledWith([
            { user_id: SYNTHETIC_USERS[0].user_id, weight: 100 },
        ]);

        rerender(
            <DistributionModal
                isOpen
                onClose={vi.fn()}
                onConfirm={vi.fn()}
                users={[]}
                revenueGoal={revenueGoal}
                scenarioName={scenarioName}
            />,
        );
        expect(screen.getByText('Nenhum vendedor cadastrado')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Confirmar Distribuição/i })).toBeNull();
    });
});

describe('Story 1.3 characterization — Pipeline projected/guaranteed commission (front)', () => {
    it('computes projected (weighted by probability) and guaranteed (won) commissions using logged-in user rules', () => {
        const loggedInProfile: Profile = {
            id: '11111111-1111-4111-8111-111111111111',
            full_name: 'Usuário Logado Sintético',
            avatar_url: null,
            commission_rules: commissionFixture.defaultRules,
        };

        const deals: Deal[] = [
            {
                id: 'd1000000-0000-4000-8000-000000000001',
                organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                title: 'Oportunidade Aberta Sintética',
                company: 'Conta Sintética',
                value: 20000,
                probability: 50,
                stage: 'proposal',
                owner: 'Outro Vendedor',
                owner_id: '22222222-2222-4222-8222-222222222222',
                tags: [],
                days_in_stage: 2,
                created_at: '2026-06-01T00:00:00.000Z',
                is_new_client: false,
                deal_products: [
                    {
                        id: 'p1',
                        organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                        deal_id: 'd1000000-0000-4000-8000-000000000001',
                        name: 'Hardware Sintético',
                        category: 'Hardware',
                        unit_price: 10000,
                        cost: 7000,
                        quantity: 2,
                        margin: 30,
                        pricing_model: 'one_time',
                    },
                ],
            },
            {
                id: 'd1000000-0000-4000-8000-000000000002',
                organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                title: 'Oportunidade Ganha Sintética',
                company: 'Conta Sintética',
                value: 10000,
                probability: 100,
                stage: 'won',
                owner: 'Outro Vendedor',
                owner_id: '22222222-2222-4222-8222-222222222222',
                tags: [],
                days_in_stage: 0,
                created_at: '2026-06-01T00:00:00.000Z',
                is_new_client: true,
                deal_products: [
                    {
                        id: 'p2',
                        organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                        deal_id: 'd1000000-0000-4000-8000-000000000002',
                        name: 'Hardware Novo Sintético',
                        category: 'Hardware',
                        unit_price: 10000,
                        cost: 7000,
                        quantity: 2,
                        margin: 30,
                        pricing_model: 'one_time',
                    },
                ],
            },
            {
                id: 'd1000000-0000-4000-8000-000000000003',
                organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                title: 'Oportunidade Perdida Sintética',
                company: 'Conta Sintética',
                value: 50000,
                probability: 0,
                stage: 'lost',
                owner: 'Outro Vendedor',
                owner_id: '22222222-2222-4222-8222-222222222222',
                tags: [],
                days_in_stage: 0,
                created_at: '2026-06-01T00:00:00.000Z',
                is_new_client: false,
                deal_products: [
                    {
                        id: 'p3',
                        organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                        deal_id: 'd1000000-0000-4000-8000-000000000003',
                        name: 'Hardware Perdido',
                        category: 'Hardware',
                        unit_price: 50000,
                        cost: 30000,
                        quantity: 1,
                        margin: 40,
                        pricing_model: 'one_time',
                    },
                ],
            },
        ];

        const metrics = computePipelineMetrics(deals, loggedInProfile);

        // Open deal commission = 379.2 * 50% = 189.6; Won deal commission = 568.8; Lost deal excluded
        expect(metrics.totalValue).toBe(20000);
        expect(metrics.weightedValue).toBe(10000);
        expect(metrics.count).toBe(1);
        expect(metrics.projected).toBeCloseTo(189.6, 8);
        expect(metrics.guaranteed).toBeCloseTo(568.8, 8);
    });
});
