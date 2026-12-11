import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDeliveryApi } from '../../src/api/delivery';
import { DEFAULT_DELIVERY_STEPS, EMPTY_DELIVERY_CHECKLIST, type DeliveryChecklist } from '../../src/contracts/handover';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createHandoverService } from '../../src/services/HandoverService';
import { createOrdersService } from '../../src/services/OrderService';
import { pgDsn, useFoundationDatabase } from './pg-harness';

const pdfParse = createRequire(import.meta.url)('pdf-parse') as (bytes: Uint8Array) => Promise<{ text: string }>;
const done = Object.fromEntries(Object.keys(EMPTY_DELIVERY_CHECKLIST).map(key => [key, true])) as typeof EMPTY_DELIVERY_CHECKLIST;

describe.skipIf(!pgDsn)('delivery checklist: responsible, acceptance term, audit and RLS (Story 8.6)', () => {
    const database = useFoundationDatabase();
    let ops: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let orders: ReturnType<typeof createOrdersService>;
    let service: ReturnType<typeof createHandoverService>;
    let admin: Actor;
    let operations: Actor;
    let seller: Actor;
    let otherSeller: Actor;
    let outsider: Actor;
    const objects = new Map<string, Buffer>();
    const bucket = {
        putObject: vi.fn(async ({ objectKey, bytes }: { objectKey: string; bytes: Buffer }) => { objects.set(objectKey, bytes); }),
        createPresignedDownloadUrl: vi.fn(async ({ objectKey }: { objectKey: string }) =>
            ({ url: `http://localhost/bucket/${objectKey}`, method: 'GET' as const, expiresInSeconds: 300 as const })),
    };

    async function seedActor(organization: string, role: Actor['role']) {
        const id = randomUUID();
        const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO profiles (id, organization_id, name, email, role) VALUES ($1,$2,'Synthetic actor',$3,$4)`, [id, organization, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }
    async function seedOrganization() {
        const id = randomUUID();
        await ops.query(`INSERT INTO organizations(id,name,slug) VALUES ($1,'Synthetic delivery',$2)`, [id, id]);
        return id;
    }
    /** An Order on a won Opportunity of the seller; Operations only sees the Opportunity once it is won. */
    async function seedOrder() {
        const deal = randomUUID();
        await ops.query(`INSERT INTO deals (id, organization_id, owner_id, title, company) VALUES ($1,$2,$3,'QAPROJETO','QACLIENTE')`,
            [deal, seller.organizationId, seller.userId]);
        await ops.query(`UPDATE deals SET stage='won', won_at=now() WHERE id=$1`, [deal]);
        const order = await app.withActor(admin, tx => orders.createManual(admin, tx, { deal_id: deal, distributor_id: null,
            billing_entity: 'infodive', items: [{ name: 'QASERVIDOR', sku: 'SYN-1', quantity: 3, unit_price_cents: 10_000, unit_cost_cents: 0 }] }));
        return order;
    }
    async function call(actor: Actor, op: string, args: unknown[]) {
        const api = createDeliveryApi({ requestActor: async () => actor, service });
        const response = await api(new Request('http://localhost/api/crm/delivery', { method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' }, body: JSON.stringify({ op, args }) }));
        return { status: response.status, body: await response.json() };
    }
    const create = (actor: Actor, orderId: string, responsibleId = operations.userId) =>
        call(actor, 'createDeliveryChecklist', [orderId, { responsible_id: responsibleId }]);
    const save = (actor: Actor, orderId: string, saved: DeliveryChecklist, change: Partial<DeliveryChecklist> = {}) =>
        call(actor, 'updateDeliveryChecklist', [orderId, {
            responsible_id: saved.responsible_id, checklist: saved.checklist, revision: saved.revision, ...change,
        }]);
    const issue = (actor: Actor, orderId: string, revision: number) => call(actor, 'issueAcceptanceTerm', [orderId, revision]);
    const download = (actor: Actor, orderId: string) => call(actor, 'getAcceptanceTermDownload', [orderId]);
    const actions = async (checklistId: string) => (await ops.query(
        'SELECT action FROM audit_events WHERE entity_id=$1 ORDER BY occurred_at, created_at', [checklistId])).rows.map(row => row.action);

    beforeAll(async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        ops = database.rolePool('crm_ops');
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        const org = await seedOrganization();
        admin = await seedActor(org, 'admin');
        operations = await seedActor(org, 'operacoes');
        seller = await seedActor(org, 'vendedor');
        otherSeller = await seedActor(org, 'vendedor');
        outsider = await seedActor(await seedOrganization(), 'admin');
        orders = createOrdersService({ runWithActor: app.withActor });
        service = createHandoverService({ runWithActor: app.withActor, bucket });
    });
    afterAll(() => vi.unstubAllEnvs());

    it('requires a responsible who is an active profile of the same Organization', async () => {
        const order = await seedOrder();
        expect(await call(operations, 'createDeliveryChecklist', [order.id, {}]))
            .toMatchObject({ status: 400, body: { error: { code: 'CRM_VALIDATION' } } });
        const archived = await seedActor(operations.organizationId, 'operacoes');
        await ops.query(`UPDATE profiles SET status='archived' WHERE id=$1`, [archived.userId]);
        for (const responsibleId of [outsider.userId, archived.userId, randomUUID()]) {
            expect(await create(operations, order.id, responsibleId))
                .toMatchObject({ status: 400, body: { error: { code: 'CRM_VALIDATION' } } });
        }
    });

    it('creates one checklist per Order and completes it when every step is done', async () => {
        const order = await seedOrder();
        const created = await create(operations, order.id);
        expect(created).toMatchObject({ status: 200, body: { data: {
            status: 'pending', revision: 1, checklist: EMPTY_DELIVERY_CHECKLIST, acceptance_term_file_id: null,
        } } });
        expect(await create(admin, order.id)).toMatchObject({ status: 409, body: { error: { code: 'CRM_CONFLICT' } } });

        const completed = await save(operations, order.id, created.body.data, { checklist: done });
        expect(completed.body.data).toMatchObject({ status: 'completed', revision: 2 });
        const reopened = await save(operations, order.id, completed.body.data, { checklist: { ...done, documentation_sent: false } });
        expect(reopened.body.data).toMatchObject({ status: 'in_progress', revision: 3 });
        expect(await save(operations, order.id, created.body.data)).toMatchObject({ status: 409 });
    });

    it('audits the change of responsible', async () => {
        const order = await seedOrder();
        const { data } = (await create(operations, order.id)).body;
        expect((await save(admin, order.id, data, { responsible_id: admin.userId })).status).toBe(200);
        expect(await actions(data.id)).toEqual(['delivery.checklist_created', 'delivery.responsible_changed']);
    });

    it('issues the term from the saved checklist and keeps the previous file when issued again', async () => {
        const order = await seedOrder();
        const { data } = (await create(operations, order.id)).body;
        expect(await download(operations, order.id)).toMatchObject({ status: 404 });
        const saved = (await save(operations, order.id, data, { checklist: { ...data.checklist, licenses_generated: true } })).body.data;

        const first = (await issue(operations, order.id, saved.revision)).body.data;
        const grant = (await download(operations, order.id)).body.data;
        expect(grant.file_id).toBe(first.acceptance_term_file_id);
        const key = grant.download_url.replace('http://localhost/bucket/', '');
        expect(key.startsWith(`${operations.organizationId}/sales_order/${order.id}/`)).toBe(true);
        // pdf.js ignores a Buffer's offset in Node's shared pool; a plain Uint8Array copy always starts at zero.
        const { text } = await pdfParse(new Uint8Array(objects.get(key)!));
        for (const expected of ['QACLIENTE', 'QAPROJETO', 'QASERVIDOR', '[OK] Licenças Geradas', '[PENDENTE] Hardware']) {
            expect(text).toContain(expected);
        }

        const second = (await issue(admin, order.id, first.revision)).body.data;
        expect(second.acceptance_term_file_id).not.toBe(first.acceptance_term_file_id);
        expect(objects.has(key)).toBe(true);
        const files = await ops.query(`SELECT status FROM stored_files WHERE entity_id=$1 AND category='acceptance_term'`, [order.id]);
        expect(files.rows).toEqual([{ status: 'active' }, { status: 'active' }]);
        expect((await actions(data.id)).filter(action => action === 'delivery.acceptance_term_issued')).toHaveLength(2);
    }, 60_000);

    it('keeps no file record or link when the bucket refuses the term', async () => {
        const order = await seedOrder();
        const { data } = (await create(operations, order.id)).body;
        bucket.putObject.mockRejectedValueOnce(new Error('synthetic bucket failure'));
        expect(await issue(operations, order.id, data.revision)).toMatchObject({ status: 500 });
        expect((await ops.query('SELECT id FROM stored_files WHERE entity_id=$1', [order.id])).rows).toEqual([]);
        expect((await call(operations, 'getDeliveryChecklist', [order.id])).body.data.checklist)
            .toMatchObject({ revision: 1, acceptance_term_file_id: null });
    }, 30_000);

    it('lets the seller only read and download the term of their own Orders', async () => {
        const order = await seedOrder();
        const { data } = (await create(operations, order.id)).body;
        const issued = (await issue(operations, order.id, data.revision)).body.data;

        expect((await call(seller, 'getDeliveryChecklist', [order.id])).body.data)
            .toMatchObject({ checklist: { id: data.id }, assignees: [] });
        expect((await download(seller, order.id)).body.data.file_id).toBe(issued.acceptance_term_file_id);
        for (const refused of [save(seller, order.id, issued), issue(seller, order.id, issued.revision), create(seller, order.id)]) {
            expect(await refused).toMatchObject({ status: 403, body: { error: { code: 'CRM_FORBIDDEN' } } });
        }
        for (const actor of [otherSeller, outsider]) {
            expect((await call(actor, 'getDeliveryChecklist', [order.id])).status).toBe(404);
            expect((await download(actor, order.id)).status).toBe(404);
        }
    }, 30_000);

    it('enforces the same rules in the database', async () => {
        const order = await seedOrder();
        await create(operations, order.id);
        const count = (actor: Actor) => app.withActor(actor, async tx =>
            (await tx.execute(sql`SELECT id FROM delivery_checklists WHERE sales_order_id = ${order.id}`)).rows.length);
        expect(await count(seller)).toBe(1);
        expect(await count(otherSeller)).toBe(0);
        expect(await count(outsider)).toBe(0);
        const sellerWrite = await app.withActor(seller, async tx =>
            (await tx.execute(sql`UPDATE delivery_checklists SET revision = 9 WHERE sales_order_id = ${order.id} RETURNING id`)).rows);
        expect(sellerWrite).toEqual([]);
        await expect(app.withActor(admin, tx => tx.execute(sql`DELETE FROM delivery_checklists WHERE sales_order_id = ${order.id}`)))
            .rejects.toThrow();
        await expect(app.withActor(admin, tx => tx.execute(
            sql`UPDATE delivery_checklists SET responsible_id = ${outsider.userId} WHERE sales_order_id = ${order.id}`)))
            .rejects.toThrow();
    });

    it('snapshots models for mixed Orders and restricts template edits to the Admin', async () => {
        const before = await seedOrder();
        const old = (await create(operations, before.id)).body.data;
        // Rows created before the migration have no step snapshot.
        await ops.query('UPDATE delivery_checklists SET steps = NULL WHERE id = $1', [old.id]);
        const defaults = (await call(admin, 'listDeliveryTemplates', [])).body.data;
        expect(defaults.hardware).toEqual({ labels: DEFAULT_DELIVERY_STEPS.map(step => step.label), revision: 0 });
        const hardware = { type: 'hardware', labels: ['Conferir entrega', 'Registrar série'], revision: 0 };
        expect((await call(operations, 'saveDeliveryTemplate', [hardware])).status).toBe(403);
        await expect(app.withActor(operations, tx => tx.execute(sql`
            INSERT INTO delivery_checklist_templates (sale_type, labels) VALUES ('hardware', ARRAY['Sintético'])
        `))).rejects.toThrow();

        expect((await call(admin, 'saveDeliveryTemplate', [hardware])).status).toBe(200);
        expect((await call(admin, 'saveDeliveryTemplate', [hardware])).status).toBe(409);
        expect((await call(admin, 'saveDeliveryTemplate', [
            { type: 'software', labels: ['conferir entrega', 'Liberar licença'], revision: 0 },
        ])).status).toBe(200);
        expect((await call(outsider, 'listDeliveryTemplates', [])).body.data).toEqual(defaults);

        const mixed = await seedOrder();
        const product = randomUUID();
        await ops.query(`INSERT INTO products (id, organization_id, name, sku, brand, category)
            VALUES ($1, $2, 'Licença sintética', 'CAT-QA', 'Sintético', 'Software')`, [product, admin.organizationId]);
        await ops.query(`INSERT INTO sales_order_items
            (organization_id, sales_order_id, product_id, name, quantity, pricing_model, is_optional, unit_price, unit_cost, position)
            VALUES ($1, $2, $3, 'Licença sintética', 1, 'one_time', false, 100, 0, 1)`, [admin.organizationId, mixed.id, product]);

        const created = await create(operations, mixed.id);
        expect(created.status).toBe(200);
        expect(created.body.data.steps.map((step: { label: string }) => step.label))
            .toEqual(['Conferir entrega', 'Registrar série', 'Liberar licença']);
        expect((await save(operations, mixed.id, created.body.data, { checklist: done })).status).toBe(400);
        expect((await call(admin, 'saveDeliveryTemplate', [{ ...hardware, labels: ['Novo rótulo'], revision: 1 }])).status).toBe(200);
        expect((await call(operations, 'getDeliveryChecklist', [mixed.id])).body.data.checklist).toEqual(created.body.data);
        expect((await call(operations, 'getDeliveryChecklist', [before.id])).body.data.checklist).toEqual(old);
        expect(await actions(admin.organizationId)).toEqual(['delivery.template_saved', 'delivery.template_saved', 'delivery.template_saved']);
    });

});
