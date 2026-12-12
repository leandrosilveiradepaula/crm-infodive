import { DEFAULT_ALERT_THRESHOLDS } from '../src/contracts/alert-thresholds';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import salesAlertsFixture from '../../test/fixtures/characterization/commission/sales-alerts.cases.json';
import type { ManualOrderInput } from '../src/contracts/order';
import type { Actor, ActorTransaction } from '../src/db/actor';
import type { StoredOrder } from '../src/repositories/sales-orders-repository';

const repository = vi.hoisted(() => ({
    listOrders: vi.fn(), lockOrder: vi.fn(), updateOrderStatus: vi.fn(), insertManualOrder: vi.fn(), deleteOrder: vi.fn(),
}));
const findAlertThresholds = vi.hoisted(() => vi.fn());
vi.mock("../src/repositories/organizations-repository", () => ({ findAlertThresholds }));
vi.mock('../src/repositories/sales-orders-repository', () => repository);
const findDeliveryChecklist = vi.hoisted(() => vi.fn());
vi.mock('../src/repositories/delivery-checklists-repository', () => ({ findDeliveryChecklist }));

const commissionData = vi.hoisted(() => ({ listOrderCommissionItems: vi.fn(), listCommissionRules: vi.fn() }));
vi.mock('../src/repositories/commission-items-repository', () => ({
    listOrderCommissionItems: commissionData.listOrderCommissionItems,
}));
vi.mock('../src/repositories/commission-rules-repository', () => ({
    listCommissionRules: commissionData.listCommissionRules,
}));
vi.mock('../src/repositories/commission-payments-repository', () => ({ listCommissionPayments: async () => new Map() }));

import { createSalesApi } from '../src/api/sales';
import { createOrdersService } from '../src/services/OrderService';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const orderId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const actor = (role: Actor['role']) => ({ userId: '11111111-1111-4111-8111-111111111111', organizationId, role }) as Actor;
const runWithActor = <T,>(_actor: Actor, work: (tx: ActorTransaction) => Promise<T>) => work({} as ActorTransaction);
const now = new Date(salesAlertsFixture.referenceNow);

function stored(change: Partial<StoredOrder> = {}): StoredOrder {
    return {
        id: orderId, organization_id: organizationId, deal_id: null, distributor_id: null, status: 'pedido_gerado',
        billing_entity: 'infodive', total: '100.00', is_manual: true, revision: 1, billed_at: null, delivered_at: null, cancelled_at: null,
        created_by: actor('admin').userId, created_at: now, updated_at: now,
        invoice_file_id: null, invoice_number: null, commission_snapshot: null, owner_id: null, is_new_client: null,
        deal_title: null, customer_name: null, seller_name: null, items: [], installments: [], ...change,
    };
}

async function call(role: Actor['role'], op: string, args: unknown[] = []) {
    const api = createSalesApi({ requestActor: async () => actor(role), service: createOrdersService({ runWithActor, now: () => now }), runWithActor });
    const response = await api(new Request('http://localhost/api/crm/sales', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' }, body: JSON.stringify({ op, args }),
    }));
    return { status: response.status, body: await response.json() };
}

const manualOrder: ManualOrderInput = { deal_id: null, distributor_id: null, billing_entity: 'infodive',
    items: [{ name: 'Item sintético', sku: null, quantity: 1, unit_price_cents: 100, unit_cost_cents: 50 }] };

beforeAll(() => { vi.stubEnv('SITE_URL', 'http://localhost'); });
afterAll(() => { vi.unstubAllEnvs(); });
beforeEach(() => {
    vi.resetAllMocks();
    findAlertThresholds.mockResolvedValue(DEFAULT_ALERT_THRESHOLDS);
});

describe('Order list', () => {
    it('returns money in cents, the allowed next statuses and the alerts calculated by the back', async () => {
        repository.listOrders.mockResolvedValue([stored({ updated_at: new Date(now.getTime() - 3 * 86_400_000) })]);
        const result = await call('operacoes', 'getSalesOrders');
        expect(result.status).toBe(200);
        expect(result.body.data).toMatchObject([{ id: orderId, total_cents: 10_000, currency: 'BRL', revision: 1,
            next_statuses: ['nf_emitida'],
            alerts: [{ type: 'faturamento_atrasado', days: 3 }] }]);
    });

    it("uses the organization thresholds when the API returns order alerts", async () => {
        repository.listOrders.mockResolvedValue([stored({ updated_at: new Date(now.getTime() - 3 * 86_400_000) })]);
        findAlertThresholds.mockResolvedValue({ ...DEFAULT_ALERT_THRESHOLDS, order_invoice_alert_days: 4 });
        expect(await call("operacoes", "getSalesAlerts")).toMatchObject({ status: 200, body: { data: [] } });
        findAlertThresholds.mockResolvedValue({ ...DEFAULT_ALERT_THRESHOLDS, order_invoice_alert_days: 2, order_invoice_high_alert_days: 2 });
        expect(await call("operacoes", "getSalesAlerts")).toMatchObject({
            status: 200, body: { data: [{ type: "faturamento_atrasado", severity: "high", days: 3 }] },
        });
    });

    it.each(salesAlertsFixture.cases)('keeps the Story 1.3 alerts: $name', async ({ order, expectedAlerts }) => {
        repository.listOrders.mockResolvedValue([stored({
            id: order.id, status: order.status as StoredOrder['status'], billing_entity: order.billing_entity as StoredOrder['billing_entity'],
            created_at: new Date(order.created_at), updated_at: new Date(order.updated_at || order.created_at),
            deal_title: order.dealTitle, customer_name: order.customerName,
            installments: order.installments.map((installment, index) => ({
                id: `synthetic-${index}`, amount_cents: 100, received_cents: 0, balance_cents: 100, due_date: installment.due_date,
                status: installment.status as 'pending',
            })),
        })]);
        expect((await call('admin', 'getSalesAlerts')).body).toEqual({ ok: true, data: expectedAlerts });
    });

    it('calculates each Order commission with the rules of the Opportunity owner, not of who asks', async () => {
        const ownerId = '22222222-2222-4222-8222-222222222222';
        const rule = (seller_id: string, rate_bps: number) => ({ seller_id, rate_bps, category: 'hardware', account_classification: 'base' });
        repository.listOrders.mockResolvedValue([stored({ owner_id: ownerId, is_new_client: false }), stored({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })]);
        commissionData.listOrderCommissionItems.mockResolvedValue([{ recordId: orderId, unitPriceCents: 1_000_000,
            costCents: 700_000, quantity: 2, pricingModel: 'one_time', productCategory: null }]);
        commissionData.listCommissionRules.mockResolvedValue([rule(actor('admin').userId, 5000), rule(ownerId, 800)]);
        const { body } = await call('admin', 'getSalesOrders');
        expect(body.data.map((order: { commission_cents: number | null }) => order.commission_cents)).toEqual([37_920, null]);
    });

    it('raises no alert for a finished Order', async () => {
        repository.listOrders.mockResolvedValue([stored({ status: 'comissao_paga', updated_at: new Date(0) })]);
        expect((await call('admin', 'getSalesAlerts')).body.data).toEqual([]);
    });

    it.each([
        ['getSalesAlerts', [{ organizationId }]],
        ['getSalesOrders', ['invalid-id']],
        ['updateSalesOrderStatus', [orderId, { revision: 1, status: 'entregue', total_cents: 0 }]],
        ['updateSalesOrderStatus', [orderId, { status: 'entregue' }]],
        ['deleteSalesOrder', [orderId]],
    ] as const)('rejects invalid arguments to %s', async (op, args) => {
        const result = await call('admin', op, [...args]);
        expect(result).toMatchObject({ status: 400, body: { error: { code: 'CRM_VALIDATION' } } });
        expect(repository.lockOrder).not.toHaveBeenCalled();
    });
});

describe('Order permissions (FR-3, FR-20)', () => {
    it.each([
        ['vendedor', 'updateSalesOrderStatus', [orderId, { revision: 1, status: 'entregue' }]],
        ['vendedor', 'deleteSalesOrder', [orderId, 1]],
        ['operacoes', 'deleteSalesOrder', [orderId, 1]],
        ['vendedor', 'createSalesOrder', [manualOrder]],
        ['operacoes', 'createSalesOrder', [manualOrder]],
    ] as const)('refuses %s on %s', async (role, op, args) => {
        const result = await call(role, op, [...args]);
        // Creation needs the Idempotency-Key before the role is even looked at.
        if (op === 'createSalesOrder') {
            await expect(createOrdersService({ runWithActor }).createManual(actor(role), {} as ActorTransaction, manualOrder))
                .rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        } else {
            expect(result).toMatchObject({ status: 403, body: { error: { code: 'CRM_FORBIDDEN' } } });
        }
        expect(repository.insertManualOrder).not.toHaveBeenCalled();
        expect(repository.updateOrderStatus).not.toHaveBeenCalled();
        expect(repository.deleteOrder).not.toHaveBeenCalled();
    });

    it('requires an Idempotency-Key to create an Order outside a closing', async () => {
        const result = await call('admin', 'createSalesOrder', [manualOrder]);
        expect(result).toMatchObject({ status: 400, body: { error: { message: 'Informe uma Idempotency-Key válida.' } } });
    });
});

describe('Order status change (AD-18)', () => {
    const advance = (status: string, revision = 1) => call('operacoes', 'updateSalesOrderStatus', [orderId, { revision, status }]);

    it('moves to the next step with the locked row as the origin', async () => {
        const locked = stored({ status: 'nf_emitida' });
        repository.lockOrder.mockResolvedValue(locked);
        repository.updateOrderStatus.mockResolvedValue(true);
        repository.listOrders.mockResolvedValue([stored({ status: 'entregue', revision: 2 })]);
        expect((await advance('entregue')).body.data).toMatchObject({ status: 'entregue', revision: 2 });
        expect(repository.updateOrderStatus).toHaveBeenCalledWith(expect.anything(), locked, 'entregue', now);
    });

    it.each([
        ['entregue', 'nf_emitida', 'Avance uma etapa por vez: a próxima etapa é "Cliente pagou".'],
        ['pedido_gerado', 'entregue', 'Avance uma etapa por vez: a próxima etapa é "NF emitida".'],
        ['entregue', 'entregue', 'O Pedido já está em "Entregue".'],
        ['cliente_pagou', 'comissao_paga', 'A Comissão paga é registrada pelo pagamento de comissão, não pela mudança de status.'],
    ])('refuses %s -> %s saying why', async (from, to, message) => {
        repository.lockOrder.mockResolvedValue(stored({ status: from as StoredOrder['status'] }));
        expect(await advance(to)).toMatchObject({ status: 409, body: { error: { code: 'CRM_CONFLICT', message } } });
        expect(repository.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('answers CRM_CONFLICT to a stale revision', async () => {
        repository.lockOrder.mockResolvedValue(stored({ revision: 2 }));
        expect(await advance('entregue')).toMatchObject({ status: 409, body: { error: { code: 'CRM_CONFLICT' } } });
        expect(repository.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('answers CRM_CONFLICT when the guarded update changes no row', async () => {
        repository.lockOrder.mockResolvedValue(stored());
        repository.updateOrderStatus.mockResolvedValue(false);
        expect(await advance('entregue')).toMatchObject({ status: 409, body: { error: { code: 'CRM_CONFLICT' } } });
    });

    it('says the Order was not found', async () => {
        repository.lockOrder.mockResolvedValue(undefined);
        expect(await advance('entregue')).toMatchObject({ status: 404, body: { error: { message: 'Pedido não encontrado.' } } });
    });
});

describe('Draft Order deletion', () => {
    const remove = () => call('admin', 'deleteSalesOrder', [orderId, 1]);

    it('deletes a draft', async () => {
        repository.lockOrder.mockResolvedValue(stored());
        repository.deleteOrder.mockResolvedValue(true);
        expect((await remove()).body).toEqual({ ok: true, data: { id: orderId } });
    });

    it('keeps a draft with a delivery checklist', async () => {
        repository.lockOrder.mockResolvedValue(stored());
        findDeliveryChecklist.mockResolvedValueOnce({ id: 'linked-checklist' });
        expect(await remove()).toMatchObject({ status: 409, body: { error: { code: 'CRM_CONFLICT' } } });
        expect(repository.deleteOrder).not.toHaveBeenCalled();
    });

    it.each([
        [{ is_manual: false }, 'Pedido gerado no fechamento não pode ser excluído.'],
        [{ status: 'nf_emitida' as const }, 'Só rascunho pode ser excluído: este Pedido já avançou.'],
    ])('keeps an Order that is not a draft (%#)', async (change, message) => {
        repository.lockOrder.mockResolvedValue(stored(change));
        expect(await remove()).toMatchObject({ status: 409, body: { error: { message } } });
        expect(repository.deleteOrder).not.toHaveBeenCalled();
    });
});
