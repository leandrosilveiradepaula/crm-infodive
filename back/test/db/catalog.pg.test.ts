import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createProductService } from '../../src/services/ProductService';
import { createPriceListService } from '../../src/services/PriceListService';
import { createProductsApi } from '../../src/api/products';
import { createPriceListsApi } from '../../src/api/price-lists';
import { listAuditEvents } from '../../src/repositories/audit-events-repository';
import { roleAllowsPermission } from '../../src/domain/permission-matrix';
import type { PriceListInput } from '../../src/contracts/price-list-import';
import { assertDatabaseSchemaCompliance } from './schema-guards';
import { pgDsn, useFoundationDatabase } from './pg-harness';

const origin = 'https://catalog.synthetic.invalid';
function request(op: string, args: unknown[] = [], key = randomUUID(), requestOrigin = origin) {
    return new Request(origin + '/api/crm/catalog', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: requestOrigin, 'Idempotency-Key': key }, body: JSON.stringify({ op, args }) });
}
function input(sku: string = randomUUID(), currency: 'BRL' | 'USD' = 'BRL'): PriceListInput {
    return { name: 'Lista sintética', manufacturer: 'Marca', fileName: 'lista.csv', currency, allowNew: true,
        rows: [{ sku, name: 'Produto sintético', category: 'Hardware', amount: '1234.5650' }] };
}

describe.skipIf(!pgDsn)('catalog on new PostgreSQL foundation (Story 5.5)', () => {
    const database = useFoundationDatabase();
    const org = randomUUID(), otherOrg = randomUUID();
    let app: ReturnType<typeof createActorDatabase>;
    let admin: Actor, seller: Actor, operations: Actor, foreign: Actor;
    let products: ReturnType<typeof createProductService>;
    let costs: ReturnType<typeof createPriceListService>;
    beforeAll(async () => {
        vi.stubEnv('SITE_URL', origin);
        vi.stubEnv('CRM_REQUEST_HASH_SECRET', 'synthetic-catalog-request-hash-secret-for-tests');
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(async () => { await app.close(); vi.unstubAllEnvs(); });
        const ops = database.rolePool('crm_ops');
        await ops.query("INSERT INTO public.organizations (id,name,slug) VALUES ($1::uuid,'Catálogo sintético',$1::text),($2::uuid,'Outra organização',$2::text)", [org, otherOrg]);
        const actors = [];
        for (const [organization, role] of [[org, 'admin'], [org, 'vendedor'], [org, 'operacoes'], [otherOrg, 'admin']]) {
            const email = randomUUID() + '@synthetic.invalid';
            await ops.query("INSERT INTO public.profiles (organization_id,name,email,role) VALUES ($1,'Pessoa sintética',$2,$3)", [organization, email, role]);
            actors.push(await app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email }));
        }
        [admin, seller, operations, foreign] = actors;
        products = createProductService({ runWithActor: app.withActor });
        costs = createPriceListService({ runWithActor: app.withActor });
    });

    it('passes schema guards and rejects business writes without actor context', async () => {
        const root = database.rolePool();
        await assertDatabaseSchemaCompliance(root);
        const raw = database.rolePool('crm_app');
        expect((await raw.query('SELECT id FROM public.products')).rows).toEqual([]);
        await expect(raw.query("INSERT INTO public.products (name,sku,brand) VALUES ('Sem ator','NO-ACTOR','Marca')"))
            .rejects.toMatchObject({ code: '42501' });
        const catalog = await root.query("SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname = ANY($1)", [['products', 'cost_price_lists', 'cost_price_list_items']]);
        expect(catalog.rows).toHaveLength(3);
        for (const row of catalog.rows) expect(row).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true });
    });

    it.each(['BRL', 'USD'] as const)('imports %s once even for concurrent new request keys and renamed files', async currency => {
        const data = input(undefined, currency);
        const preview = await costs.preview(admin, data);
        const handler = createPriceListsApi({ requestActor: async () => admin, service: costs, runWithActor: app.withActor });
        const results = await Promise.all([1, 2].map(() => handler(request('confirmPriceListAction', [data, preview.data, randomUUID()]))));
        const bodies = await Promise.all(results.map(response => response.json()));
        for (const response of results) expect(response.status).toBe(200);
        expect(bodies[0]).toEqual(bodies[1]);
        const receipt = bodies[0].data;
        const replay = await costs.confirm(admin, { ...data, name: 'Outro rótulo', fileName: 'renomeado.csv' }, preview.data);
        expect(replay).toEqual(receipt);
        const items = await costs.items(admin, receipt.id);
        expect(items.data).toHaveLength(1);
        expect(items.data[0]).toMatchObject({ amount: '1234.57', disposition: 'create', sku: data.rows[0].sku });
        const lists = await costs.list(admin);
        expect(lists.data.filter(list => list.id === receipt.id)).toHaveLength(1);
        const catalog = await products.list(admin);
        expect(catalog.filter(product => product.sku === data.rows[0].sku)).toHaveLength(1);
        const audit = await app.withActor(admin, listAuditEvents);
        expect(audit.filter(event => event.entity_id === receipt.id && event.action === 'cost_price_list.imported')).toHaveLength(1);
        expect((await products.list(foreign)).some(product => product.sku === data.rows[0].sku)).toBe(false);
        await expect(costs.items(foreign, receipt.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
    });

    it('accepts exactly 500 rows and refuses 501 with a Portuguese error', async () => {
        const data = input();
        data.rows = Array.from({ length: 500 }, (_, index) => ({ ...data.rows[0], sku: randomUUID() + '-' + index }));
        const preview = await costs.preview(admin, data);
        const receipt = await costs.confirm(admin, data, preview.data);
        expect(receipt.total).toBe(500);
        expect((await costs.items(admin, receipt.id)).data).toHaveLength(500);
        await expect(costs.preview(admin, { ...data, rows: [...data.rows, { ...data.rows[0], sku: randomUUID() }] }))
            .rejects.toMatchObject({ code: 'CRM_VALIDATION', message: 'Máximo de 500 itens por importação.' });
    });

    it('makes history and items immutable for crm_app, even with an admin actor', async () => {
        const data = input();
        const receipt = await costs.confirm(admin, data, (await costs.preview(admin, data)).data);
        for (const statement of [
            sql`UPDATE public.cost_price_lists SET name = 'Alterada' WHERE id = ${receipt.id}::uuid`,
            sql`DELETE FROM public.cost_price_lists WHERE id = ${receipt.id}::uuid`,
            sql`UPDATE public.cost_price_list_items SET amount = 1 WHERE batch_id = ${receipt.id}::uuid`,
            sql`DELETE FROM public.cost_price_list_items WHERE batch_id = ${receipt.id}::uuid`,
            sql`TRUNCATE public.cost_price_list_items`,
        ]) await expect(app.withActor(admin, tx => tx.execute(statement))).rejects.toMatchObject({ cause: { code: '42501' } });
        expect((await costs.items(admin, receipt.id)).data[0].amount).toBe('1234.57');
    });

    it('matches the matrix for reads and rejects every non-admin write through service, API and RLS', async () => {
        const made = await products.create(admin, { name: 'Leitura', sku: randomUUID(), brand: 'Marca' });
        for (const actor of [seller, operations]) {
            expect(roleAllowsPermission(actor.role, 'products:read')).toBe(true);
            expect((await products.list(actor)).some(product => product.id === made.data.id)).toBe(true);
            expect((await costs.list(actor)).success).toBe(true);
            const productApi = createProductsApi({ requestActor: async () => actor, service: products });
            for (const [op, args] of [['createProduct', [{ name: 'Recusado', sku: randomUUID(), brand: 'Marca' }]],
                ['updateProduct', [made.data.id, { name: 'Recusado' }]], ['deleteProduct', [made.data.id]], ['duplicateProduct', [made.data.id]]] as const) {
                const response = await productApi(request(op, [...args]));
                expect(response.status).toBe(403);
                expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
            }
            const data = input();
            const preview = (await costs.preview(admin, data)).data;
            const costsApi = createPriceListsApi({ requestActor: async () => actor, service: costs, runWithActor: app.withActor });
            for (const [op, args] of [['previewPriceListAction', [data]], ['confirmPriceListAction', [data, preview, randomUUID()]]] as const) {
                const response = await costsApi(request(op, [...args]));
                expect(response.status).toBe(403);
                expect(await response.json()).toMatchObject({ error: { code: 'CRM_FORBIDDEN' } });
            }
            await expect(app.withActor(actor, tx => tx.execute(sql`INSERT INTO public.products (name,sku,brand) VALUES ('Recusado', ${randomUUID()}, 'Marca')`)))
                .rejects.toMatchObject({ cause: { code: '42501' } });
            expect((await app.withActor(actor, tx => tx.execute(sql`UPDATE public.products SET name = 'Recusado' WHERE id = ${made.data.id}::uuid RETURNING id`))).rows).toEqual([]);
        }
    });

    it('preserves earlier costs when newer rows omit them and keeps both currencies explicit', async () => {
        const first = input();
        const product = await products.create(admin, { name: first.rows[0].name, sku: first.rows[0].sku, brand: first.manufacturer });
        first.allowNew = false;
        await costs.confirm(admin, first, (await costs.preview(admin, first)).data);
        const second = { ...first, currency: 'USD' as const, rows: [{ ...first.rows[0], amount: '2.3450' }] };
        await costs.confirm(admin, second, (await costs.preview(admin, second)).data);
        const missing = { ...first, currency: null, rows: [{ ...first.rows[0], amount: null }] };
        await costs.confirm(admin, missing, (await costs.preview(admin, missing)).data);
        const refs = await costs.references(admin, product.data.id);
        expect(refs.data.map(ref => [ref.currency, ref.amount])).toEqual([['USD', '2.35'], ['BRL', '1234.57']]);
        await expect(products.remove(admin, product.data.id)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
    });

    it('supports catalog mutations and rejects stale previews, foreign IDs, forged fields and origins', async () => {
        const created = await products.create(admin, { name: 'Original', sku: randomUUID(), brand: 'Marca' });
        await products.update(admin, created.data.id, { name: 'Editado', show_sku_on_proposal: false });
        await products.update(admin, created.data.id, { description: 'Descrição', icon: 'Package', subcategory: 'Rede' });
        await products.update(admin, created.data.id, { description: null, icon: null, subcategory: null });
        expect((await products.list(admin)).find(product => product.id === created.data.id))
            .toMatchObject({ description: '', icon: 'Server', subcategory: undefined, show_sku_on_proposal: false });
        const copy = await products.duplicate(admin, created.data.id);
        expect(copy.data).toMatchObject({ name: 'Editado (Cópia)', show_sku_on_proposal: false });
        await products.remove(admin, copy.data.id);
        await expect(products.update(foreign, created.data.id, { name: 'Recusado' })).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        const data = input(created.data.sku);
        const preview = await costs.preview(admin, data);
        await products.update(admin, created.data.id, { name: 'Nova revisão' });
        await expect(costs.confirm(admin, data, preview.data)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        const api = createProductsApi({ requestActor: async () => admin, service: products });
        expect((await api(request('createProduct', [{ name: 'P', sku: 'P', brand: 'M', organization_id: otherOrg }]))).status).toBe(400);
        expect((await api(request('deleteProduct', [created.data.id], randomUUID(), 'https://foreign.synthetic.invalid'))).status).toBe(403);
        expect((await api(request('updateProductPrice', [created.data.id, 20]))).status).toBe(404);
    });

    it('rolls product creation, list receipt and items back when audit insertion fails', async () => {
        const data = input();
        const before = await costs.list(admin);
        const migrator = database.rolePool('crm_migrator');
        try {
            await migrator.query(`CREATE FUNCTION public.synthetic_reject_catalog_audit() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN IF NEW.action = 'cost_price_list.imported' THEN RAISE EXCEPTION 'SYNTHETIC_AUDIT_FAILURE'; END IF; RETURN NEW; END $$`);
            await migrator.query('CREATE TRIGGER synthetic_reject_catalog_audit BEFORE INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.synthetic_reject_catalog_audit()');
            await expect(costs.confirm(admin, data, (await costs.preview(admin, data)).data)).rejects.toThrow();
            expect(await costs.list(admin)).toEqual(before);
            expect((await products.list(admin)).some(product => product.sku === data.rows[0].sku)).toBe(false);
        } finally {
            await migrator.query('DROP TRIGGER IF EXISTS synthetic_reject_catalog_audit ON public.audit_events');
            await migrator.query('DROP FUNCTION IF EXISTS public.synthetic_reject_catalog_audit()');
        }
    });
});
