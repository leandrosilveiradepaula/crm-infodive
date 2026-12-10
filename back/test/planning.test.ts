import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlanningApi } from '../src/api/planning';
import { planningPremisesSchema, type PlanningPremises } from '../src/contracts/planning';
import type { Actor, ActorTransaction } from '../src/db/actor';
import { diffGoals, distributeGoals, plannedGoals, projectScenario } from '../src/domain/planning';

const ID = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const actor = (role: Actor['role']) => ({ userId: ID, organizationId: ORG, role }) as Actor;
const premises: PlanningPremises = {
    staff: [{ role: 'Vendedor', salary_cents: 500_000, count: 2, ramp_up_months: 0 }],
    payroll_tax_percent: 50,
    fixed_costs: [{ name: 'Aluguel', value_cents: 500_000 }],
    variable_costs: [{ name: 'Impostos', percent: 20 }],
    goal: { mode: 'profit_absolute', amount_cents: 2_000_000 },
    average_ticket_cents: 800_000,
    conversion_rate_percent: 25,
    quarterly_percentages: { q1: 25, q2: 25, q3: 25, q4: 25 },
};
const weights = [{ seller_id: ID, weight: 100 }];
const operations = [
    ['listScenarios', []], ['calculate', [premises, null]],
    ['previewDistribution', [{ scenario_id: ID, year: 2027, weights: null }]],
    ['createScenario', [{ name: 'Base', premises }]], ['deleteScenario', [ID]],
    ['applyScenario', [{ scenario_id: ID, year: 2027, weights }]],
] as const;
const request = (op: string, args: readonly unknown[], headers: Record<string, string> = {}) =>
    new Request('http://localhost/api/crm/planning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost', ...headers },
        body: JSON.stringify({ op, args }),
    });

describe('planning contract and permission matrix (Story 9.7)', () => {
    const runWithActor = vi.fn(async (_actor: Actor, _work: (tx: ActorTransaction) => Promise<unknown>): Promise<never> => {
        void _actor; void _work;
        throw new Error('Request reached the database');
    });
    const apiFor = (role: Actor['role']) => createPlanningApi({ requestActor: async () => actor(role), runWithActor });
    beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('SITE_URL', 'http://localhost'); });
    afterEach(() => { vi.unstubAllEnvs(); });

    it.each(['vendedor', 'operacoes'] as const)('denies every operation to %s before opening a transaction', async (role) => {
        for (const [op, args] of operations) {
            const response = await apiFor(role)(request(op, args, { 'Idempotency-Key': 'synthetic-key-0001' }));
            expect(response.status, op).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
        }
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it('calculates the premises on screen on the server, without touching the database', async () => {
        const response = await apiFor('admin')(request('calculate', [premises, null]));
        expect(await response.json()).toMatchObject({ ok: true, data: { comparison: null, metrics: {
            total_headcount: 2, effective_fixed_costs_cents: 2_000_000, monthly_revenue_goal_cents: 5_000_000,
            net_profit_cents: 2_000_000, required_deals: 7, required_opportunities: 28, quarterly_sum_percent: 100,
        } } });
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it('refuses to apply without an Idempotency-Key', async () => {
        const response = await apiFor('admin')(request('applyScenario', [{ scenario_id: ID, year: 2027, weights }]));
        expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it.each([
        { organization_id: ORG }, { owner_id: ID }, { monthly_revenue_goal_cents: 1 },
        { goal: { mode: 'revenue', percent: 10 } }, { average_ticket_cents: 10.5 },
        { quarterly_percentages: { q1: 101, q2: 0, q3: 0, q4: 0 } },
    ])('rejects forged or invalid premises %j', (extra) => {
        expect(planningPremisesSchema.safeParse({ ...premises, ...extra }).success).toBe(false);
    });
});

describe('what applying a scenario writes (Story 9.7)', () => {
    const planned = plannedGoals(distributeGoals(
        projectScenario(premises).monthly_revenue_goal_cents, premises.quarterly_percentages, weights,
    ));

    it('writes the year, four quarters and twelve months of each Seller', () => {
        expect(planned).toHaveLength(17);
        expect(planned.filter((goal) => goal.period === 'month').every((goal) => goal.target_cents === 5_000_000)).toBe(true);
        expect(planned.find((goal) => goal.period === 'year')?.target_cents).toBe(60_000_000);
        expect(planned.filter((goal) => goal.period === 'quarter').map((goal) => goal.target_cents))
            .toEqual([15_000_000, 15_000_000, 15_000_000, 15_000_000]);
    });

    it('creates only what is missing, updates only what differs and writes nothing the second time', () => {
        const [year, quarter] = planned;
        const existing = [{ ...year, target_cents: 1 }, { ...quarter }];
        const first = diffGoals(planned, existing);
        expect(first.create).toHaveLength(15);
        expect(first.update).toEqual([{ previous: existing[0], target_cents: year.target_cents }]);
        expect(diffGoals(planned, planned)).toEqual({ create: [], update: [] });
    });
});
