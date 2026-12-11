import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createSalesApi } from '../../src/api/sales';
import type { OrderRecord } from '../../src/contracts/order';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createOrdersService } from '../../src/services/OrderService';
import { pgDsn, useFoundationDatabase } from './pg-harness';

describe.skipIf(!pgDsn)('installment payments: balance, reversal, idempotency and RLS (Story 8.3)', () => {
    const database = useFoundationDatabase();
    let ops: Pool;
    let fixtures: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let service: ReturnType<typeof createOrdersService>;
    let admin: Actor;
    let operations: Actor;
    let seller: Actor;
    let outsider: Actor;

    async function seedActor(organization: string, role: Actor['role']) {
        const id = randomUUID();
        const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO profiles (id, organization_id, name, email, role) VALUES ($1,$2,'Synthetic actor',$3,$4)`, [id, organization, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }
    async function seedOrganization() {
        const id = randomUUID();
        await ops.query(`INSERT INTO organizations(id,name,slug) VALUES ($1,'Synthetic payments',$2)`, [id, id]);
        return id;
    }
    /** An Order of the seller with one installment of R$ 333,34, as the invoice would create it. */
    async function seedInstallment() {
        const deal = randomUUID();
        await ops.query(`INSERT INTO deals (id, organization_id, owner_id, title, company) VALUES ($1,$2,$3,'Synthetic project','Synthetic company')`,
            [deal, seller.organizationId, seller.userId]);
        const order = await app.withActor(admin, tx => service.createManual(admin, tx, { deal_id: deal, distributor_id: null,
            billing_entity: 'infodive', items: [{ name: 'Synthetic item', sku: 'SYN-1', quantity: 1, unit_price_cents: 33_334, unit_cost_cents: 0 }] }));
        await app.withActor(operations, tx => tx.execute(sql`INSERT INTO sales_order_installments (sales_order_id, amount, due_date)
            VALUES (${order.id}, 333.34, '2027-01-15')`));
        const [installment] = (await service.get(admin, order.id)).installments;
        return { order, id: installment.id };
    }
    async function call(actor: Actor, op: string, args: unknown[], key: string = randomUUID()) {
        const api = createSalesApi({ requestActor: async () => actor, service, runWithActor: app.withActor });
        const response = await api(new Request('http://localhost/api/crm/sales', { method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost', 'Idempotency-Key': key },
            body: JSON.stringify({ op, args }) }));
        return { status: response.status, body: await response.json() };
    }
    const pay = (actor: Actor, id: string, amount_cents: number, key?: string) =>
        call(actor, 'registerInstallmentPayment', [id, { amount_cents }], key);
    const installmentOf = (result: { body: { data: OrderRecord } }) => result.body.data.installments[0];
    const row = async (id: string) => (await ops.query(
        'SELECT received_amount, status FROM sales_order_installments WHERE id=$1', [id])).rows[0];

    beforeAll(async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        vi.stubEnv('CRM_REQUEST_HASH_SECRET', 'synthetic-payment-request-hash-secret-for-tests');
        ops = database.rolePool('crm_ops');
        fixtures = database.rolePool();
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        const org = await seedOrganization();
        admin = await seedActor(org, 'admin');
        operations = await seedActor(org, 'operacoes');
        seller = await seedActor(org, 'vendedor');
        outsider = await seedActor(await seedOrganization(), 'admin');
        service = createOrdersService({ runWithActor: app.withActor });
    });
    afterAll(() => vi.unstubAllEnvs());

    it('keeps the received amount and the balance in cents until it is paid, auditing each payment', async () => {
        const { id } = await seedInstallment();
        const first = await pay(operations, id, 10_000);
        expect(first.status).toBe(200);
        expect(installmentOf(first)).toMatchObject({ status: 'partial', received_cents: 10_000, balance_cents: 23_334 });
        const last = await pay(admin, id, 23_334);
        expect(installmentOf(last)).toMatchObject({ status: 'paid', received_cents: 33_334, balance_cents: 0 });
        expect(await row(id)).toEqual({ received_amount: '333.34', status: 'paid' });
        const audit = await fixtures.query(`SELECT actor_id, "after"->>'received_cents' AS received FROM audit_events
            WHERE entity_id=$1 AND action='installment.payment_registered' ORDER BY ("after"->>'received_cents')::int`, [id]);
        expect(audit.rows).toEqual([{ actor_id: operations.userId, received: '10000' }, { actor_id: admin.userId, received: '33334' }]);
    });

    it('counts a repeated request once', async () => {
        const { id } = await seedInstallment();
        const key = randomUUID();
        const first = await pay(operations, id, 10_000, key);
        expect(await pay(operations, id, 10_000, key)).toEqual(first);
        expect(await row(id)).toEqual({ received_amount: '100.00', status: 'partial' });
    });

    it('never receives more than the amount, even with two payments at once', async () => {
        const { id } = await seedInstallment();
        const results = await Promise.all([pay(operations, id, 20_000), pay(admin, id, 20_000)]);
        expect(results.map(result => result.status).sort()).toEqual([200, 400]);
        expect(await row(id)).toEqual({ received_amount: '200.00', status: 'partial' });
    });

    it('reverses everything, auditing the amount taken back', async () => {
        const { id } = await seedInstallment();
        await pay(operations, id, 33_334);
        const reversed = await call(operations, 'reverseInstallmentPayment', [id]);
        expect(installmentOf(reversed)).toMatchObject({ status: 'pending', received_cents: 0, balance_cents: 33_334 });
        const audit = await fixtures.query(`SELECT actor_id, "before"->>'received_cents' AS reversed FROM audit_events
            WHERE entity_id=$1 AND action='installment.payment_reversed'`, [id]);
        expect(audit.rows).toEqual([{ actor_id: operations.userId, reversed: '33334' }]);
    });

    it('refuses the reversal once the commission was paid', async () => {
        const { id, order } = await seedInstallment();
        await pay(operations, id, 33_334);
        await ops.query(`UPDATE sales_orders SET status='comissao_paga' WHERE id=$1`, [order.id]);
        expect(await call(admin, 'reverseInstallmentPayment', [id])).toMatchObject({ status: 409 });
        expect(await row(id)).toEqual({ received_amount: '333.34', status: 'paid' });
    });

    it('lets a seller read but not pay, and hides it from another organization', async () => {
        const { id, order } = await seedInstallment();
        expect(await pay(seller, id, 1)).toMatchObject({ status: 403 });
        expect(await call(seller, 'reverseInstallmentPayment', [id])).toMatchObject({ status: 403 });
        expect((await service.get(seller, order.id)).installments).toHaveLength(1);
        expect((await app.withActor(seller, tx => tx.execute(sql`UPDATE sales_order_installments
            SET status='paid', received_amount=amount WHERE id=${id}`))).rowCount).toBe(0);
        expect(await pay(outsider, id, 1)).toMatchObject({ status: 404 });
    });

    it('never lets the app rewrite the amount or save a status that disagrees with what was received', async () => {
        const { id } = await seedInstallment();
        await expect(app.withActor(admin, tx => tx.execute(sql`UPDATE sales_order_installments SET amount=1 WHERE id=${id}`)))
            .rejects.toMatchObject({ cause: { code: '42501' } });
        await expect(app.withActor(admin, tx => tx.execute(sql`UPDATE sales_order_installments SET status='paid' WHERE id=${id}`)))
            .rejects.toMatchObject({ cause: { code: '23514' } });
    });
});
