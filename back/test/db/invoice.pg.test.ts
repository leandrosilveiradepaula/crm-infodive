import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import type { OrderRecord } from '../../src/contracts/order';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import type { StorageBucketPort, StorageObjectReader } from '../../src/repositories/storage-bucket-repository';
import { createInvoiceService } from '../../src/services/InvoiceService';
import { createOrdersService } from '../../src/services/OrderService';
import fixture from '../../../test/fixtures/characterization/closing/invoice-installments-cases.json';
import { pgDsn, useFoundationDatabase } from './pg-harness';

type InvoiceCase = (typeof fixture.cases)[number];

const nfeXml = (number: string, total: number, installments: InvoiceCase['installments']) =>
    `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe><ide><nNF>${number}</nNF><dhEmi>2026-12-01T09:00:00-03:00</dhEmi></ide>`
    + `<emit><xNome>Emitente Sintético</xNome></emit><total><ICMSTot><vNF>${total.toFixed(2)}</vNF></ICMSTot></total><cobr>`
    + installments.map(item => `<dup><dVenc>${item.dueDate}</dVenc><vDup>${item.amount.toFixed(2)}</vDup></dup>`).join('')
    + '</cobr></infNFe></NFe></nfeProc>';

/** Text of a readable DANFE whose access key carries the invoice number and a valid check digit. */
function danfeText(number: string, total: number) {
    const base = `3526120000000000019155001${number.padStart(9, '0')}100000001`;
    let sum = 0;
    for (let index = base.length - 1, weight = 2; index >= 0; index--) {
        sum += Number(base[index]) * weight;
        weight = weight === 9 ? 2 : weight + 1;
    }
    const digit = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    return `DANFE CHAVE DE ACESSO ${base}${digit} DATA DE EMISSÃO 01/12/2026 VALOR TOTAL DA NOTA ${total.toFixed(2).replace('.', ',')}`;
}

describe.skipIf(!pgDsn)('invoice: reading, installments, status and RLS (Story 8.2)', () => {
    const database = useFoundationDatabase();
    let ops: Pool;
    let fixtures: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let orders: ReturnType<typeof createOrdersService>;
    let invoices: ReturnType<typeof createInvoiceService>;
    let admin: Actor;
    let operations: Actor;
    let seller: Actor;
    let otherSeller: Actor;
    let outsider: Actor;
    let pdfText = '';
    const objects = new Map<string, { bytes: Buffer; contentType: string }>();
    const clock = new Date('2026-12-10T12:00:00Z');

    const bucket = {
        createPresignedUploadUrl: async ({ contentType, sizeBytes }: { contentType: string; sizeBytes: number }) => ({
            url: 'http://localhost/synthetic-upload', method: 'PUT' as const, expiresInSeconds: 300 as const,
            requiredHeaders: { 'content-type': contentType, 'content-length': String(sizeBytes) } }),
        createPresignedDownloadUrl: async () => ({ url: 'http://localhost/synthetic-download', method: 'GET' as const, expiresInSeconds: 300 as const }),
        headObject: async ({ objectKey }: { objectKey: string }) => {
            const object = objects.get(objectKey);
            return object ? { contentType: object.contentType, sizeBytes: object.bytes.length } : null;
        },
        getObject: async ({ objectKey }: { objectKey: string }) => objects.get(objectKey)?.bytes ?? null,
    } as unknown as StorageBucketPort & StorageObjectReader;

    async function seedActor(organization: string, role: Actor['role']) {
        const id = randomUUID();
        const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO profiles (id, organization_id, name, email, role) VALUES ($1,$2,'Synthetic actor',$3,$4)`, [id, organization, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }
    async function seedOrganization() {
        const id = randomUUID();
        await ops.query(`INSERT INTO organizations(id,name,slug) VALUES ($1,'Synthetic invoices',$2)`, [id, id]);
        return id;
    }
    async function createOrder(total: number, status = 'pedido_gerado', owner: Actor = seller): Promise<OrderRecord> {
        const deal = randomUUID();
        await ops.query(`INSERT INTO deals (id, organization_id, owner_id, title, company) VALUES ($1,$2,$3,'Synthetic project','Synthetic company')`,
            [deal, owner.organizationId, owner.userId]);
        const created = await app.withActor(admin, tx => orders.createManual(admin, tx, { deal_id: deal, distributor_id: null,
            billing_entity: 'infodive', items: [{ name: 'Synthetic item', sku: 'SYN-1', quantity: 1,
                unit_price_cents: total * 100, unit_cost_cents: 0 }] }));
        if (status === 'pedido_gerado') return created;
        // Set directly: the service only moves one step at a time (13.8), and this preset is the characterized starting point.
        await app.withActor(admin, tx => tx.execute(sql`UPDATE sales_orders SET status = ${status} WHERE id = ${created.id}`));
        return { ...created, status: status as OrderRecord['status'] };
    }
    async function upload(orderId: string, body: string, contentType = 'application/xml') {
        const bytes = Buffer.from(body);
        const grant = await invoices.requestUpload(operations, orderId,
            { file_name: contentType === 'application/pdf' ? 'danfe.pdf' : 'nfe.xml', content_type: contentType, size_bytes: bytes.length });
        objects.set(grant.file.object_key, { bytes, contentType });
        return grant.file.id;
    }
    const installmentRows = async (orderId: string) => (await ops.query(
        'SELECT amount, due_date::text AS due_date, status FROM sales_order_installments WHERE sales_order_id=$1 ORDER BY due_date', [orderId])).rows;

    beforeAll(async () => {
        ops = database.rolePool('crm_ops');
        fixtures = database.rolePool();
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        const org = await seedOrganization();
        admin = await seedActor(org, 'admin');
        operations = await seedActor(org, 'operacoes');
        seller = await seedActor(org, 'vendedor');
        otherSeller = await seedActor(org, 'vendedor');
        outsider = await seedActor(await seedOrganization(), 'admin');
        orders = createOrdersService({ runWithActor: app.withActor, now: () => clock });
        invoices = createInvoiceService({ runWithActor: app.withActor, bucket, now: () => clock, readPdfText: async () => pdfText });
    });

    it.each(fixture.cases)('keeps the characterized behavior: $id', async (testCase: InvoiceCase) => {
        const order = await createOrder(testCase.orderTotalValue, testCase.initialOrderStatus);
        const isPdf = testCase.fileExtension === 'pdf';
        pdfText = danfeText(testCase.invoiceNumber, testCase.orderTotalValue);
        const fileId = await upload(order.id,
            isPdf ? '%PDF-1.4 synthetic' : nfeXml(testCase.invoiceNumber, testCase.orderTotalValue, testCase.installments),
            isPdf ? 'application/pdf' : 'application/xml');

        const attached = await invoices.attach(operations, order.id, { revision: order.revision, file_id: fileId });

        expect(attached).toMatchObject({ status: testCase.expectedFinalStatus, invoice_number: testCase.invoiceNumber,
            revision: order.revision + 1 });
        expect(attached.billed_at).not.toBeNull();
        expect(attached.installments).toHaveLength(testCase.expectedInstallmentCount);
        expect(attached.installments.reduce((sum, item) => sum + item.amount_cents, 0)).toBe(Math.round(testCase.expectedInstallmentsSum * 100));
        expect(await installmentRows(order.id)).toEqual(testCase.installments.map(item =>
            ({ amount: item.amount.toFixed(2), due_date: item.dueDate, status: 'pending' })));

        // Replaying the same attachment writes nothing.
        expect(await invoices.attach(operations, order.id, { revision: order.revision, file_id: fileId })).toEqual(attached);
        expect(await installmentRows(order.id)).toHaveLength(testCase.expectedInstallmentCount);
        const audit = await fixtures.query(`SELECT actor_id FROM audit_events WHERE entity_id=$1 AND action='order.invoice_attached'`, [order.id]);
        expect(audit.rows).toEqual([{ actor_id: operations.userId }]);
    });

    it('refuses a second invoice and keeps the first', async () => {
        const order = await createOrder(100);
        const body = (number: string) => nfeXml(number, 100, [{ dueDate: '2027-01-10', amount: 100 }]);
        const first = await invoices.attach(operations, order.id, { revision: 1, file_id: await upload(order.id, body('101')) });
        const other = await upload(order.id, body('102'));
        await expect(invoices.attach(operations, order.id, { revision: first.revision, file_id: other }))
            .rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        expect(await installmentRows(order.id)).toHaveLength(1);
    });

    it('saves nothing when the file is unreadable', async () => {
        const order = await createOrder(100);
        const fileId = await upload(order.id, '<nfeProc>');
        await expect(invoices.attach(operations, order.id, { revision: 1, file_id: fileId }))
            .rejects.toMatchObject({ code: 'CRM_VALIDATION', message: 'XML inválido ou incompleto.' });
        expect(await orders.get(admin, order.id)).toMatchObject({ status: 'pedido_gerado', revision: 1, invoice_number: null, installments: [] });
    });

    it('lets the owner of the opportunity download it and nobody else without access', async () => {
        const order = await createOrder(100);
        const fileId = await upload(order.id, nfeXml('103', 100, [{ dueDate: '2027-01-10', amount: 100 }]));
        await invoices.attach(operations, order.id, { revision: 1, file_id: fileId });

        await expect(invoices.downloadUrl(seller, order.id)).resolves.toMatchObject({ download_url: 'http://localhost/synthetic-download' });
        await expect(invoices.downloadUrl(otherSeller, order.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(invoices.downloadUrl(outsider, order.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        expect((await orders.get(seller, order.id)).installments).toHaveLength(1);
        expect(await app.withActor(otherSeller, async tx => (await tx.execute(sql`SELECT id FROM sales_order_installments
            WHERE sales_order_id=${order.id}`)).rows)).toEqual([]);
    });

    it('refuses installments written by a seller or with a status other than pending', async () => {
        const order = await createOrder(100);
        await expect(app.withActor(seller, tx => tx.execute(sql`INSERT INTO sales_order_installments (sales_order_id, amount, due_date)
            VALUES (${order.id}, 1, '2027-01-01')`))).rejects.toMatchObject({ cause: { code: '42501' } });
        await expect(app.withActor(admin, tx => tx.execute(sql`INSERT INTO sales_order_installments (sales_order_id, amount, due_date, status)
            VALUES (${order.id}, 1, '2027-01-01', 'paid')`))).rejects.toMatchObject({ cause: { code: '42501' } });
    });
});
