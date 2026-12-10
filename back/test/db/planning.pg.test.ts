import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPlanningApi } from '../../src/api/planning';
import type { PlanningPremises } from '../../src/contracts/planning';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createPlanningService } from '../../src/services/PlanningService';
import { createSellerGoalsService } from '../../src/services/SellerGoalsService';
import { pgDsn, useFoundationDatabase } from './pg-harness';
import { assertDatabaseSchemaCompliance } from './schema-guards';

const premises: PlanningPremises = {
    staff: [{ role: 'Vendedor', salary_cents: 500_000, count: 2, ramp_up_months: 0 }],
    payroll_tax_percent: 50,
    fixed_costs: [{ name: 'Aluguel', value_cents: 500_000 }],
    variable_costs: [{ name: 'Impostos', percent: 20 }],
    goal: { mode: 'revenue', amount_cents: 10_000_000 },
    average_ticket_cents: 800_000,
    conversion_rate_percent: 25,
    quarterly_percentages: { q1: 15, q2: 25, q3: 30, q4: 30 },
};

describe.skipIf(!pgDsn)('planning scenarios and their application (Story 9.7)', () => {
    const database = useFoundationDatabase();
    const orgA = randomUUID();
    const orgB = randomUUID();
    let ops: Pool;
    let root: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let service: ReturnType<typeof createPlanningService>;
    let goals: ReturnType<typeof createSellerGoalsService>;
    let admin: Actor;
    let otherAdmin: Actor;
    let foreignAdmin: Actor;
    let sellerA: Actor;
    let sellerB: Actor;
    let operations: Actor;

    async function seedActor(organizationId: string, role: Actor['role'], name: string) {
        const email = `${randomUUID()}@example.invalid`;
        await ops.query(`INSERT INTO public.profiles (organization_id, name, email, role) VALUES ($1, $2, $3, $4)`,
            [organizationId, name, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }

    const weights = (a = 60, b = 40) => [{ seller_id: sellerA.userId, weight: a }, { seller_id: sellerB.userId, weight: b }];

    async function apply(input: { scenario_id: string; year: number; weights: ReturnType<typeof weights> }, key = randomUUID()) {
        const api = createPlanningApi({ requestActor: async () => admin, runWithActor: app.withActor, service });
        const response = await api(new Request('http://localhost/api/crm/planning', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost', 'Idempotency-Key': key },
            body: JSON.stringify({ op: 'applyScenario', args: [input] }),
        }));
        return response.json();
    }

    const goalsOf = (year: number) => goals.list(admin, { year });
    const auditCount = async (action: string) => Number((await root.query(
        `SELECT count(*) AS total FROM public.audit_events WHERE action = $1 AND organization_id = $2`, [action, orgA],
    )).rows[0].total);

    beforeAll(async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        vi.stubEnv('CRM_REQUEST_HASH_SECRET', 'synthetic-test-value'.repeat(3));
        ops = database.rolePool('crm_ops');
        root = database.rolePool();
        await ops.query(`INSERT INTO public.organizations (id, name, slug)
            VALUES ($1, 'Synthetic planning A', $2), ($3, 'Synthetic planning B', $4)`, [orgA, orgA, orgB, orgB]);
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        admin = await seedActor(orgA, 'admin', 'Admin Sintético');
        otherAdmin = await seedActor(orgA, 'admin', 'Outro Admin');
        sellerA = await seedActor(orgA, 'vendedor', 'Vendedor Alfa');
        sellerB = await seedActor(orgA, 'vendedor', 'Vendedor Beta');
        operations = await seedActor(orgA, 'operacoes', 'Operações Sintético');
        foreignAdmin = await seedActor(orgB, 'admin', 'Admin Externo');
        service = createPlanningService({ runWithActor: app.withActor });
        goals = createSellerGoalsService({ runWithActor: app.withActor });
    });
    afterAll(() => { vi.unstubAllEnvs(); });

    it('passes the catalog guards with FORCE RLS', async () => {
        await expect(assertDatabaseSchemaCompliance(root)).resolves.toBeUndefined();
        const table = await root.query(`SELECT relrowsecurity, relforcerowsecurity FROM pg_class
            WHERE oid = 'public.planning_scenarios'::regclass`);
        expect(table.rows).toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);
    });

    it('keeps a Scenario private to the Admin who saved it, in the database too', async () => {
        const saved = await service.create(admin, { name: 'Meu cenário', premises });
        expect(saved).toMatchObject({ total_headcount: 2, monthly_revenue_goal_cents: 10_000_000, premises });
        expect((await service.list(admin)).map((item) => item.id)).toContain(saved.id);

        for (const actor of [otherAdmin, foreignAdmin]) {
            expect(await service.list(actor)).toEqual([]);
            await expect(service.delete(actor, saved.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
            await expect(service.preview(actor, { scenario_id: saved.id, year: 2027, weights: null }))
                .rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        }
        for (const actor of [otherAdmin, sellerA, operations, foreignAdmin]) {
            const visible = await app.withActor(actor, (tx) => tx.execute(sql`
                SELECT id FROM public.planning_scenarios WHERE id = ${saved.id}::uuid`));
            expect(visible.rows).toEqual([]);
        }
        await expect(app.withActor(sellerA, (tx) => tx.execute(sql`
            INSERT INTO public.planning_scenarios (name, premises) VALUES ('Forjado', '{}'::jsonb)`)))
            .rejects.toMatchObject({ cause: { code: '42501' } });

        await expect(service.delete(admin, saved.id)).resolves.toEqual({ id: saved.id });
        expect(await auditCount('planning_scenario.deleted')).toBe(1);
    });

    it('writes every Seller goal of the year once, however many times it is applied', async () => {
        const scenario = await service.create(admin, { name: 'Aplicar', premises });
        const input = { scenario_id: scenario.id, year: 2031, weights: weights() };
        const key = randomUUID();

        const first = await apply(input, key);
        expect(first).toEqual({ ok: true, data: { seller_count: 2, created_count: 34, updated_count: 0 } });
        const stored = await goalsOf(2031);
        expect(stored).toHaveLength(34);
        const alpha = stored.filter((goal) => goal.seller_id === sellerA.userId);
        expect(alpha.find((goal) => goal.period === 'year')?.target_cents).toBe(72_000_000);
        expect(alpha.filter((goal) => goal.period === 'quarter').map((goal) => goal.target_cents))
            .toEqual([10_800_000, 18_000_000, 21_600_000, 21_600_000]);
        expect(alpha.filter((goal) => goal.period === 'month').every((goal) => goal.target_cents === 6_000_000)).toBe(true);

        const goalAudits = await auditCount('seller_goal.created');
        expect(await apply(input, key)).toEqual(first); // same key replays the stored answer
        expect(await apply(input)).toEqual({ ok: true, data: { seller_count: 2, created_count: 0, updated_count: 0 } });
        expect(await goalsOf(2031)).toEqual(stored);
        expect(await auditCount('seller_goal.created')).toBe(goalAudits);
        expect(await auditCount('planning_scenario.applied')).toBe(1);
    });

    it('overwrites existing goals, says how many first and audits before and after', async () => {
        const manual = await goals.create(admin, {
            seller_id: sellerA.userId, year: 2032, period: 'year', period_number: 1, currency: 'BRL', target_cents: 1,
        });
        const scenario = await service.create(admin, { name: 'Sobrescrever', premises });

        const preview = await service.preview(admin, { scenario_id: scenario.id, year: 2032, weights: weights() });
        expect(preview).toMatchObject({ overwritten_goal_count: 1, weights_valid: true, total_weight_percent: 100 });

        expect(await apply({ scenario_id: scenario.id, year: 2032, weights: weights() }))
            .toMatchObject({ data: { created_count: 33, updated_count: 1 } });
        const audit = await root.query(`SELECT "before", "after" FROM public.audit_events
            WHERE entity_id = $1 AND action = 'seller_goal.updated'`, [manual.id]);
        expect(audit.rows[0].before.target_cents).toBe(1);
        expect(audit.rows[0].after.target_cents).toBe(72_000_000);
    });

    it('writes nothing when the weights are refused', async () => {
        const scenario = await service.create(admin, { name: 'Recusado', premises });
        for (const refused of [weights(60, 39), [{ seller_id: sellerA.userId, weight: 100 }]]) {
            expect(await apply({ scenario_id: scenario.id, year: 2033, weights: refused }))
                .toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });
        }
        expect(await goalsOf(2033)).toEqual([]);
    });

    it('offers an equal split over the active Sellers only', async () => {
        const scenario = await service.create(admin, { name: 'Igual', premises });
        const preview = await service.preview(admin, { scenario_id: scenario.id, year: 2034, weights: null });
        expect(preview.sellers.map((seller) => [seller.name, seller.weight, seller.monthly_cents]))
            .toEqual([['Vendedor Alfa', 50, 5_000_000], ['Vendedor Beta', 50, 5_000_000]]);
    });
});
