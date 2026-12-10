import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@crm/back/contracts/auth';
import type { PlanningDistribution, PlanningScenario } from '@crm/back/contracts/planning';
import { RpcClientError } from '@/api-clients/rpc-client';
import { DEFAULT_PLANNING_FORM, fromPremises, toPremises } from '@/components/goals/planning/planning-form';

const mocks = vi.hoisted(() => ({
    permissions: [] as Permission[],
    listPlanningScenarios: vi.fn(),
    calculatePlanning: vi.fn(),
    createPlanningScenario: vi.fn(),
    deletePlanningScenario: vi.fn(),
    previewPlanningDistribution: vi.fn(),
    applyPlanningScenario: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
}));

vi.mock('@/hooks/usePermissions', () => ({
    usePermissions: () => ({ can: (permission: Permission) => mocks.permissions.includes(permission) }),
}));
vi.mock('@/api-clients/planning', () => ({
    listPlanningScenarios: mocks.listPlanningScenarios,
    calculatePlanning: mocks.calculatePlanning,
    createPlanningScenario: mocks.createPlanningScenario,
    deletePlanningScenario: mocks.deletePlanningScenario,
    previewPlanningDistribution: mocks.previewPlanningDistribution,
    applyPlanningScenario: mocks.applyPlanningScenario,
}));
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

import { DistributionModal } from '@/components/goals/DistributionModal';
import { PlanningTab } from '@/components/goals/tabs/PlanningTab';

const SCENARIO: Pick<PlanningScenario, 'id' | 'name'> = { id: '11111111-1111-4111-8111-111111111111', name: 'Cenário sintético' };
const ANA = '22222222-2222-4222-8222-222222222222';
const BIA = '33333333-3333-4333-8333-333333333333';
const preview = (overrides: Partial<PlanningDistribution> = {}): PlanningDistribution => ({
    monthly_revenue_goal_cents: 10_000_000, total_weight_percent: 100, weights_valid: true, overwritten_goal_count: 2,
    sellers: [
        { seller_id: ANA, name: 'Ana Sintética', weight: 50, monthly_cents: 5_000_000, yearly_cents: 60_000_000, quarterly_cents: [0, 0, 0, 0] },
        { seller_id: BIA, name: 'Bia Sintética', weight: 50, monthly_cents: 5_000_000, yearly_cents: 60_000_000, quarterly_cents: [0, 0, 0, 0] },
    ],
    ...overrides,
});

describe('Planning on the server API (Story 9.7)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.permissions = ['planning:read'];
        mocks.listPlanningScenarios.mockResolvedValue([]);
        mocks.previewPlanningDistribution.mockResolvedValue(preview());
    });
    afterEach(() => cleanup());

    it('shows only what the server calculated for the premises on screen', async () => {
        mocks.calculatePlanning.mockResolvedValue({ comparison: null, metrics: {
            total_headcount: 6, total_payroll_with_taxes_cents: 0, total_fixed_expenses_cents: 0,
            effective_fixed_costs_cents: 0, total_variable_percent: 0, monthly_revenue_goal_cents: 100,
            gross_revenue_cents: 100, ramp_up_loss_cents: 0, projected_gross_revenue_cents: 100, variable_costs_cents: 0,
            gross_margin_cents: 100, net_profit_cents: 100, net_margin_percent: 100,
            required_deals: 4321, required_opportunities: 8765, break_even_cents: 0, quarterly_sum_percent: 80,
        } });

        render(<PlanningTab />);

        expect(await screen.findByText('8765')).toBeVisible();
        expect(screen.getByText('4321')).toBeVisible();
        expect(screen.getByText(/A soma dos trimestres deve ser 100% \(Atual: 80%\)/)).toBeVisible();
        expect(mocks.calculatePlanning).toHaveBeenCalledWith(toPremises(DEFAULT_PLANNING_FORM), null);
    });

    it('shows a calculation failure instead of stale or invented numbers', async () => {
        mocks.calculatePlanning.mockRejectedValue(new RpcClientError('CRM_INTERNAL', 'Falha ao calcular.'));
        render(<PlanningTab />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao calcular.');
        expect(screen.queryByText('Calculadora Reversa de Funil')).not.toBeInTheDocument();
    });

    it('tells a role without access and asks the server nothing', () => {
        mocks.permissions = [];
        render(<PlanningTab />);
        expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão');
        expect(mocks.calculatePlanning).not.toHaveBeenCalled();
    });

    it('restores a saved scenario to the same premises', () => {
        const premises = toPremises(DEFAULT_PLANNING_FORM);
        expect(toPremises(fromPremises(premises))).toEqual(premises);
    });

    it('applies the server split, warns about overwritten goals and retries with the same key', async () => {
        mocks.applyPlanningScenario
            .mockRejectedValueOnce(new RpcClientError('CRM_INTERNAL', 'Sem conexão.'))
            .mockResolvedValueOnce({ seller_count: 2, created_count: 32, updated_count: 2 });
        const onClose = vi.fn();
        const user = userEvent.setup();
        render(<DistributionModal scenario={SCENARIO} onClose={onClose} />);

        const ana = await screen.findByRole('listitem', { name: 'Ana Sintética' });
        expect(ana).toHaveTextContent('Mensal: R$ 50.000,00 · Anual: R$ 600.000,00');
        expect(screen.getByText(/2 Metas existentes serão substituídas/)).toBeVisible();

        const confirm = screen.getByRole('button', { name: 'Aplicar Metas' });
        await user.click(confirm);
        expect(mocks.toastError).toHaveBeenCalledWith('Sem conexão.');
        expect(onClose).not.toHaveBeenCalled();
        await user.click(confirm);

        const [first, second] = mocks.applyPlanningScenario.mock.calls;
        expect(first[0]).toEqual({ scenario_id: SCENARIO.id, year: new Date().getFullYear(),
            weights: [{ seller_id: ANA, weight: 50 }, { seller_id: BIA, weight: 50 }] });
        expect(second).toEqual(first);
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('does not let the Admin apply weights the server refuses', async () => {
        mocks.previewPlanningDistribution.mockImplementation(async ({ weights }) => (weights
            ? preview({ weights_valid: false, total_weight_percent: 90 }) : preview()));
        const user = userEvent.setup();
        render(<DistributionModal scenario={SCENARIO} onClose={vi.fn()} />);

        const row = await screen.findByRole('listitem', { name: 'Ana Sintética' });
        const input = within(row).getByRole('spinbutton');
        await user.clear(input);
        await user.type(input, '40');

        expect(await screen.findByText('Soma: 90% — ajuste para 100%')).toBeVisible();
        expect(screen.getByRole('button', { name: 'Aplicar Metas' })).toBeDisabled();
    });
});
