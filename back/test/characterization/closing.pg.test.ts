import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { calculateDealValue, type ProductPriceItem } from '../../src/contracts/dealCalculations';
import {
    createDisposableCommercialDb,
    resolveCharacterizationPgDsn,
    sqlBool,
    sqlJsonb,
    sqlNumber,
    sqlText,
    sqlUuid,
    type DisposableCommercialDb,
} from './pg-harness';

interface DistributorFixture {
    key: string;
    name: string;
}

interface ClosingProductFixture {
    key: string;
    name: string;
    sku: string;
    quantity: number;
    unit_price: number;
    cost: number;
    margin: number;
    pricing_model: 'one_time' | 'monthly' | 'annual';
    is_optional: boolean;
    parent_key: string | null;
    distributor_key: string | null;
}

interface ClosingOrderExpectation {
    distributorKey: string | null;
    billingEntity: 'infodive' | 'distributor';
    status: string;
    totalValue: number;
    itemCount: number;
}

interface DealClosingCase {
    id: string;
    description: string;
    billingType: 'direct' | 'indirect';
    products: ClosingProductFixture[];
    expectedFunnelValue: number;
    expectedOrders: ClosingOrderExpectation[];
    expectedClosingTotal: number;
    expectedFunnelVsOrderDifference: number;
}

interface DealClosingFixture {
    distributors: DistributorFixture[];
    cases: DealClosingCase[];
}

interface ManualOrderItemFixture {
    product_sku: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    cost: number;
    margin: number;
}

interface ManualOrderValidCase {
    id: string;
    description: string;
    billingEntity: 'infodive' | 'distributor';
    declaredTotalValue: number;
    items: ManualOrderItemFixture[];
    expectedStatus: string;
    expectedPersistedTotalValue: number;
    expectedItemCount: number;
}

interface ManualOrderRejectedCase {
    id: string;
    description: string;
    billingEntity: 'infodive' | 'distributor';
    declaredTotalValue: number;
    items: ManualOrderItemFixture[];
    expectedError: string;
}

interface ManualOrderFixture {
    validCases: ManualOrderValidCase[];
    rejectedCases: ManualOrderRejectedCase[];
}

interface InvoiceInstallmentInput {
    dueDate: string;
    amount: number;
}

interface InvoiceCase {
    id: string;
    description: string;
    orderTotalValue: number;
    initialOrderStatus: string;
    fileExtension: 'xml' | 'pdf';
    invoiceNumber: string;
    installments: InvoiceInstallmentInput[];
    expectedFinalStatus: string;
    expectedInstallmentCount: number;
    expectedInstallmentsSum: number;
}

interface InvoiceFixture {
    cases: InvoiceCase[];
}

interface PersistedOrderSummary {
    id: string;
    distributor_id: string | null;
    billing_entity: string;
    status: string;
    total_value: number;
    item_count: number;
}

interface CloseDealRpcResponse {
    success: boolean;
    replayed: boolean;
    won_at: string;
    orders: Array<{ id: string; distributor_id: string | null; total_value: number }>;
}

interface ManualOrderRpcResponse {
    id: string;
    status: string;
    billing_entity: string;
    total_value: number;
}

interface LinkInvoiceRpcResponse {
    success: boolean;
    replayed: boolean;
    order_id: string;
    installments?: number;
}

interface PersistedInstallmentRow {
    due_date: string;
    amount: number;
    status: string;
}

const fixtureDir = resolve(__dirname, '../../../test/fixtures/characterization/closing');

function loadFixture<T>(fileName: string): T {
    return JSON.parse(readFileSync(resolve(fixtureDir, fileName), 'utf-8')) as T;
}

const dealClosingFixture = loadFixture<DealClosingFixture>('deal-closing-cases.json');
const manualOrderFixture = loadFixture<ManualOrderFixture>('manual-order-cases.json');
const invoiceFixture = loadFixture<InvoiceFixture>('invoice-installments-cases.json');

// Validate DSN eagerly: invalid or non-local DSN throws instead of silently skipping.
const pgDsn = resolveCharacterizationPgDsn();

function toDealCalculationItems(products: ClosingProductFixture[]): ProductPriceItem[] {
    return products.map((item) => ({
        id: item.key,
        name: item.name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        cost: item.cost,
        margin: item.margin,
        pricing_model: item.pricing_model,
        is_optional: item.is_optional,
        parent_id: item.parent_key,
    }));
}

describe.skipIf(!pgDsn)('characterization (PostgreSQL): closing, orders, and installments (Story 1.2)', () => {
    let db: DisposableCommercialDb;
    const orgId = randomUUID();
    const sellerId = randomUUID();
    const distributorIdByKey = new Map<string, string>();
    const distributorKeyById = new Map<string, string>();

    beforeAll(() => {
        if (!pgDsn) {
            throw new Error('CRM_PG_REQUIRED: missing disposable PostgreSQL DSN');
        }
        db = createDisposableCommercialDb(pgDsn);

        db.execSql(`
            INSERT INTO auth.users(id) VALUES (${sqlUuid(sellerId)});
            INSERT INTO public.profiles(id, organization_id, full_name, email, role, status)
            VALUES (
                ${sqlUuid(sellerId)},
                ${sqlUuid(orgId)},
                'Synthetic Seller',
                'seller@example.invalid',
                'vendedor',
                'active'
            );
        `);

        for (const dist of dealClosingFixture.distributors) {
            const distId = randomUUID();
            distributorIdByKey.set(dist.key, distId);
            distributorKeyById.set(distId, dist.key);
            db.execSql(`
                INSERT INTO public.accounts(id, organization_id, name, relationship_type)
                VALUES (${sqlUuid(distId)}, ${sqlUuid(orgId)}, ${sqlText(dist.name)}, 'distributor');
            `);
        }
    }, 60_000);

    afterAll(() => {
        db?.cleanup();
    }, 30_000);

    function createSyntheticDealWithEvidence(
        title: string,
        billingType: 'direct' | 'indirect',
        initialValue = 0,
    ): { dealId: string; evidenceId: string } {
        const dealId = randomUUID();
        const evidenceId = randomUUID();
        db.execSql(`
            INSERT INTO public.deals(id, organization_id, title, company, owner_id, stage, billing_type, value)
            VALUES (
                ${sqlUuid(dealId)},
                ${sqlUuid(orgId)},
                ${sqlText(title)},
                'Synthetic Client Corp',
                ${sqlUuid(sellerId)},
                'negotiation',
                ${sqlText(billingType)},
                ${sqlNumber(initialValue)}
            );
            INSERT INTO public.documents(id, organization_id, entity_type, entity_id, category, file_path)
            VALUES (
                ${sqlUuid(evidenceId)},
                ${sqlUuid(orgId)},
                'deal',
                ${sqlUuid(dealId)},
                'ordem_compra',
                ${sqlText(`${orgId}/deals/${dealId}/synthetic-po.pdf`)}
            );
        `);
        return { dealId, evidenceId };
    }

    function insertDealProducts(dealId: string, products: ClosingProductFixture[]): void {
        const productIdByKey = new Map<string, string>();
        for (const item of products) {
            productIdByKey.set(item.key, randomUUID());
        }

        for (const item of products) {
            const productId = productIdByKey.get(item.key);
            const parentId = item.parent_key ? productIdByKey.get(item.parent_key) ?? null : null;
            const distributorId = item.distributor_key
                ? distributorIdByKey.get(item.distributor_key) ?? null
                : null;

            db.execSql(`
                INSERT INTO public.deal_products(
                    id, organization_id, deal_id, parent_id, distributor_id,
                    name, sku, quantity, unit_price, cost, margin,
                    pricing_model, is_optional
                ) VALUES (
                    ${sqlUuid(productId)},
                    ${sqlUuid(orgId)},
                    ${sqlUuid(dealId)},
                    ${sqlUuid(parentId)},
                    ${sqlUuid(distributorId)},
                    ${sqlText(item.name)},
                    ${sqlText(item.sku)},
                    ${sqlNumber(item.quantity)},
                    ${sqlNumber(item.unit_price)},
                    ${sqlNumber(item.cost)},
                    ${sqlNumber(item.margin)},
                    ${sqlText(item.pricing_model)},
                    ${sqlBool(item.is_optional)}
                );
            `);
        }
    }

    it.each(dealClosingFixture.cases)(
        'crm_close_deal_atomic — $id: $description',
        (testCase) => {
            const funnelValue = calculateDealValue(toDealCalculationItems(testCase.products));
            expect(funnelValue).toBe(testCase.expectedFunnelValue);

            const { dealId, evidenceId } = createSyntheticDealWithEvidence(
                `Deal ${testCase.id}`,
                testCase.billingType,
                funnelValue,
            );
            insertDealProducts(dealId, testCase.products);

            const rpcResult = db.callRpcJson<CloseDealRpcResponse>('crm_close_deal_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(dealId),
                sqlUuid(evidenceId),
            ]);

            expect(rpcResult.success).toBe(true);
            expect(rpcResult.replayed).toBe(false);
            expect(rpcResult.orders).toHaveLength(testCase.expectedOrders.length);

            const persistedOrders = db.queryJson<PersistedOrderSummary[]>(`
                SELECT coalesce(json_agg(row_data ORDER BY row_data.distributor_id NULLS FIRST), '[]'::json)
                FROM (
                    SELECT
                        s.id,
                        s.distributor_id,
                        s.billing_entity,
                        s.status,
                        s.total_value::double precision AS total_value,
                        (SELECT count(*)::int FROM public.sales_order_items i WHERE i.sales_order_id = s.id) AS item_count
                    FROM public.sales_orders s
                    WHERE s.organization_id = ${sqlUuid(orgId)} AND s.deal_id = ${sqlUuid(dealId)}
                ) AS row_data
            `);

            const actualOrders = persistedOrders
                .map((order) => ({
                    distributorKey: order.distributor_id
                        ? distributorKeyById.get(order.distributor_id) ?? 'unknown'
                        : null,
                    billingEntity: order.billing_entity,
                    status: order.status,
                    totalValue: order.total_value,
                    itemCount: order.item_count,
                }))
                .sort((a, b) => (a.distributorKey ?? '').localeCompare(b.distributorKey ?? ''));

            const expectedSorted = [...testCase.expectedOrders].sort((a, b) =>
                (a.distributorKey ?? '').localeCompare(b.distributorKey ?? ''),
            );

            expect(actualOrders).toEqual(expectedSorted);

            const actualClosingTotal = actualOrders.reduce((acc, order) => acc + order.totalValue, 0);
            expect(actualClosingTotal).toBe(testCase.expectedClosingTotal);
            expect(actualClosingTotal - funnelValue).toBe(testCase.expectedFunnelVsOrderDifference);

            const dealState = db.queryJson<{ stage: string; probability: number; has_won_at: boolean }>(`
                SELECT json_build_object(
                    'stage', d.stage,
                    'probability', d.probability,
                    'has_won_at', d.won_at IS NOT NULL
                )
                FROM public.deals d
                WHERE d.id = ${sqlUuid(dealId)}
            `);
            expect(dealState).toEqual({ stage: 'won', probability: 100, has_won_at: true });
        },
    );

    it('crm_close_deal_atomic — replays idempotently without duplicating orders or items', () => {
        const baseCase = dealClosingFixture.cases[0];
        const { dealId, evidenceId } = createSyntheticDealWithEvidence(
            'Deal idempotent replay',
            baseCase.billingType,
            baseCase.expectedFunnelValue,
        );
        insertDealProducts(dealId, baseCase.products);

        const first = db.callRpcJson<CloseDealRpcResponse>('crm_close_deal_atomic', [
            sqlUuid(orgId),
            sqlUuid(sellerId),
            sqlUuid(dealId),
            sqlUuid(evidenceId),
        ]);
        const replay = db.callRpcJson<CloseDealRpcResponse>('crm_close_deal_atomic', [
            sqlUuid(orgId),
            sqlUuid(sellerId),
            sqlUuid(dealId),
            sqlUuid(evidenceId),
        ]);

        expect(first.replayed).toBe(false);
        expect(replay.replayed).toBe(true);
        expect(replay.won_at).toBe(first.won_at);
        expect(replay.orders.map((order) => order.id)).toEqual(first.orders.map((order) => order.id));

        const counts = db.queryJson<{ orders: number; items: number }>(`
            SELECT json_build_object(
                'orders', (SELECT count(*)::int FROM public.sales_orders WHERE deal_id = ${sqlUuid(dealId)}),
                'items', (
                    SELECT count(*)::int
                    FROM public.sales_order_items i
                    JOIN public.sales_orders o ON o.id = i.sales_order_id
                    WHERE o.deal_id = ${sqlUuid(dealId)}
                )
            )
        `);
        expect(counts).toEqual({ orders: 1, items: baseCase.products.length });
    });

    it.each(manualOrderFixture.validCases)(
        'crm_create_order_atomic — $id: $description',
        (testCase) => {
            const { dealId } = createSyntheticDealWithEvidence(`Manual ${testCase.id}`, 'direct');
            const requestId = randomUUID();
            const orderPayload = {
                deal_id: dealId,
                billing_entity: testCase.billingEntity,
                total_value: testCase.declaredTotalValue,
            };

            const created = db.callRpcJson<ManualOrderRpcResponse>('crm_create_order_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(requestId),
                sqlJsonb(orderPayload),
                sqlJsonb(testCase.items),
            ]);

            expect(created.status).toBe(testCase.expectedStatus);
            expect(created.billing_entity).toBe(testCase.billingEntity);
            expect(Number(created.total_value)).toBe(testCase.expectedPersistedTotalValue);

            const persisted = db.queryJson<{ total_value: number; item_count: number }>(`
                SELECT json_build_object(
                    'total_value', s.total_value::double precision,
                    'item_count', (SELECT count(*)::int FROM public.sales_order_items WHERE sales_order_id = s.id)
                )
                FROM public.sales_orders s
                WHERE s.id = ${sqlUuid(created.id)}
            `);
            expect(persisted).toEqual({
                total_value: testCase.expectedPersistedTotalValue,
                item_count: testCase.expectedItemCount,
            });

            // Exact replay returns the same order ID without creating a second order.
            const replayed = db.callRpcJson<ManualOrderRpcResponse>('crm_create_order_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(requestId),
                sqlJsonb(orderPayload),
                sqlJsonb(testCase.items),
            ]);
            expect(replayed.id).toBe(created.id);

            // Reusing the same request ID with a different payload fails with CRM_ORDER_REQUEST_CONFLICT.
            const conflictErr = db.expectRpcError('crm_create_order_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(requestId),
                sqlJsonb({ ...orderPayload, total_value: testCase.declaredTotalValue + 10 }),
                sqlJsonb(testCase.items),
            ]);
            expect(conflictErr).toContain('CRM_ORDER_REQUEST_CONFLICT');
        },
    );

    it.each(manualOrderFixture.rejectedCases)(
        'crm_create_order_atomic — $id: $description',
        (testCase) => {
            const { dealId } = createSyntheticDealWithEvidence(`Manual rejected ${testCase.id}`, 'direct');
            const requestId = randomUUID();
            const err = db.expectRpcError('crm_create_order_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(requestId),
                sqlJsonb({
                    deal_id: dealId,
                    billing_entity: testCase.billingEntity,
                    total_value: testCase.declaredTotalValue,
                }),
                sqlJsonb(testCase.items),
            ]);
            expect(err).toContain(testCase.expectedError);
        },
    );

    it.each(invoiceFixture.cases)(
        'crm_link_invoice_atomic — $id: $description',
        (testCase) => {
            const { dealId } = createSyntheticDealWithEvidence(`Invoice ${testCase.id}`, 'direct');
            const requestId = randomUUID();
            const createdOrder = db.callRpcJson<ManualOrderRpcResponse>('crm_create_order_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(requestId),
                sqlJsonb({
                    deal_id: dealId,
                    billing_entity: 'infodive',
                    total_value: testCase.orderTotalValue,
                }),
                sqlJsonb([
                    {
                        product_sku: 'INV-ITEM',
                        product_name: 'Synthetic Invoice Item',
                        quantity: 1,
                        unit_price: testCase.orderTotalValue,
                        cost: testCase.orderTotalValue * 0.7,
                        margin: 30,
                    },
                ]),
            ]);

            if (testCase.initialOrderStatus !== 'pedido_gerado') {
                db.execSql(`
                    UPDATE public.sales_orders
                    SET status = ${sqlText(testCase.initialOrderStatus)}
                    WHERE id = ${sqlUuid(createdOrder.id)} AND organization_id = ${sqlUuid(orgId)};
                `);
            }

            const invoicePath = `${orgId}/invoices/${createdOrder.id}_${randomUUID()}.${testCase.fileExtension}`;
            const reservation = db.callRpcJson<{ success: boolean }>('crm_reserve_storage_upload', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlText('invoice'),
                sqlUuid(createdOrder.id),
                sqlText(invoicePath),
            ]);
            expect(reservation.success).toBe(true);

            const linked = db.callRpcJson<LinkInvoiceRpcResponse>('crm_link_invoice_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(createdOrder.id),
                sqlText(testCase.initialOrderStatus),
                sqlText(invoicePath),
                sqlText(testCase.invoiceNumber),
                sqlJsonb(testCase.installments),
            ]);

            expect(linked).toEqual({
                success: true,
                replayed: false,
                order_id: createdOrder.id,
                installments: testCase.expectedInstallmentCount,
            });

            const persistedOrder = db.queryJson<{
                status: string;
                invoice_url: string | null;
                tax_invoice_number: string | null;
                has_billed_at: boolean;
            }>(`
                SELECT json_build_object(
                    'status', s.status,
                    'invoice_url', s.invoice_url,
                    'tax_invoice_number', s.tax_invoice_number,
                    'has_billed_at', s.billed_at IS NOT NULL
                )
                FROM public.sales_orders s
                WHERE s.id = ${sqlUuid(createdOrder.id)}
            `);

            expect(persistedOrder).toEqual({
                status: testCase.expectedFinalStatus,
                invoice_url: invoicePath,
                tax_invoice_number: testCase.invoiceNumber,
                has_billed_at: true,
            });

            const persistedInstallments = db.queryJson<PersistedInstallmentRow[]>(`
                SELECT coalesce(
                    json_agg(
                        json_build_object(
                            'due_date', to_char(i.due_date, 'YYYY-MM-DD'),
                            'amount', i.amount::double precision,
                            'status', i.status
                        )
                        ORDER BY i.due_date, i.id
                    ),
                    '[]'::json
                )
                FROM public.sales_order_installments i
                WHERE i.sales_order_id = ${sqlUuid(createdOrder.id)} AND i.organization_id = ${sqlUuid(orgId)}
            `);

            expect(persistedInstallments).toEqual(
                testCase.installments.map((inst) => ({
                    due_date: inst.dueDate,
                    amount: inst.amount,
                    status: 'pending',
                })),
            );

            const persistedSum = Number(
                persistedInstallments.reduce((acc, inst) => acc + inst.amount, 0).toFixed(2),
            );
            expect(persistedSum).toBe(testCase.expectedInstallmentsSum);

            // Replaying the exact same invoice link is idempotent and does not duplicate installments.
            const replayed = db.callRpcJson<LinkInvoiceRpcResponse>('crm_link_invoice_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(createdOrder.id),
                sqlText(testCase.initialOrderStatus),
                sqlText(invoicePath),
                sqlText(testCase.invoiceNumber),
                sqlJsonb(testCase.installments),
            ]);
            expect(replayed).toEqual({
                success: true,
                replayed: true,
                order_id: createdOrder.id,
            });

            // Linking a different invoice number to the same order fails with CRM_INVOICE_ALREADY_LINKED.
            const conflictPath = `${orgId}/invoices/${createdOrder.id}_${randomUUID()}.${testCase.fileExtension}`;
            const conflictErr = db.expectRpcError('crm_link_invoice_atomic', [
                sqlUuid(orgId),
                sqlUuid(sellerId),
                sqlUuid(createdOrder.id),
                sqlText(testCase.expectedFinalStatus),
                sqlText(conflictPath),
                sqlText('999999'),
                sqlJsonb([]),
            ]);
            expect(conflictErr).toContain('CRM_INVOICE_ALREADY_LINKED');
        },
    );
});
