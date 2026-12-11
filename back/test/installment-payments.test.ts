import { DEFAULT_ALERT_THRESHOLDS } from '../src/contracts/alert-thresholds';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor, ActorTransaction } from '../src/db/actor';

const repository = vi.hoisted(() => ({ lockInstallment: vi.fn(), saveInstallmentPayment: vi.fn(), listOrders: vi.fn() }));
vi.mock('../src/repositories/organizations-repository', () => ({ findAlertThresholds: async () => DEFAULT_ALERT_THRESHOLDS }));
vi.mock('../src/repositories/sales-orders-repository', () => repository);

import { createOrdersService } from '../src/services/OrderService';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const orderId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const installmentId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const actor = (role: Actor['role']) => ({ userId: '11111111-1111-4111-8111-111111111111', organizationId, role }) as Actor;
const tx = {} as ActorTransaction;
const now = new Date('2026-12-10T12:00:00Z');
const service = createOrdersService({ runWithActor: (_actor, work) => work(tx), now: () => now });

const order = { id: orderId, status: 'nf_emitida' };
const installment = (amount_cents: number, received_cents: number) => ({ id: installmentId, amount_cents, received_cents });
function holds(amount: number, received: number, status = 'nf_emitida') {
    repository.lockInstallment.mockResolvedValue({ order: { ...order, status }, installment: installment(amount, received) });
}
const pay = (amount_cents: number, role: Actor['role'] = 'operacoes') =>
    service.registerPayment(actor(role), tx, installmentId, { amount_cents });
const reverse = (role: Actor['role'] = 'operacoes') => service.reversePayment(actor(role), installmentId);

beforeEach(() => {
    vi.clearAllMocks();
    repository.saveInstallmentPayment.mockResolvedValue(true);
    repository.listOrders.mockResolvedValue([{ ...order, organization_id: organizationId, billing_entity: 'infodive', total: '1000.00',
        is_manual: false, revision: 2, created_at: now, updated_at: now, billed_at: null, delivered_at: null, deal_title: null,
        items: [], installments: [] }]);
});

describe('registering an installment payment (FR-23)', () => {
    it.each([
        { amount: 33_334, received: 0, payment: 10_000, next: 10_000, status: 'partial' },
        { amount: 33_334, received: 0, payment: 33_334, next: 33_334, status: 'paid' },
        { amount: 33_334, received: 10_000, payment: 23_333, next: 33_333, status: 'partial' },
        { amount: 33_334, received: 10_000, payment: 23_334, next: 33_334, status: 'paid' },
    ])('a payment of $payment over $received received of $amount leaves it $status', async ({ amount, received, payment, next, status }) => {
        holds(amount, received);
        await pay(payment);
        expect(repository.saveInstallmentPayment).toHaveBeenCalledWith(tx, {
            orderId, installment: installment(amount, received), received_cents: next, status,
            action: 'installment.payment_registered', now,
        });
    });

    it('refuses more than the balance, saying how much is left', async () => {
        holds(33_334, 10_000);
        await expect(pay(23_335)).rejects.toMatchObject({ code: 'CRM_VALIDATION', message: 'O pagamento passa do saldo da Parcela (R$ 233,34).' });
        expect(repository.saveInstallmentPayment).not.toHaveBeenCalled();
    });

    it('refuses a payment on a paid installment', async () => {
        holds(33_334, 33_334);
        await expect(pay(1)).rejects.toMatchObject({ code: 'CRM_CONFLICT', message: 'A Parcela já está paga.' });
    });

    it('refuses a seller before reading the installment', async () => {
        await expect(pay(1, 'vendedor')).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(reverse('vendedor')).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(repository.lockInstallment).not.toHaveBeenCalled();
    });

    it('answers not found for an installment this organization does not see', async () => {
        repository.lockInstallment.mockResolvedValue(null);
        await expect(pay(1)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(reverse()).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
    });
});

describe('reversing the payments of an installment', () => {
    it.each([10_000, 33_334])('takes everything back when %s was received', async received => {
        holds(33_334, received);
        await reverse('admin');
        expect(repository.saveInstallmentPayment).toHaveBeenCalledWith(tx, {
            orderId, installment: installment(33_334, received), received_cents: 0, status: 'pending',
            action: 'installment.payment_reversed', now,
        });
    });

    it('refuses when nothing was received', async () => {
        holds(33_334, 0);
        await expect(reverse()).rejects.toMatchObject({ code: 'CRM_CONFLICT', message: 'A Parcela não tem pagamento para estornar.' });
    });

    it('refuses once the commission of the Order was paid', async () => {
        holds(33_334, 33_334, 'comissao_paga');
        await expect(reverse()).rejects.toMatchObject({ code: 'CRM_CONFLICT',
            message: 'A comissão deste Pedido já foi paga; o estorno não é permitido.' });
        expect(repository.saveInstallmentPayment).not.toHaveBeenCalled();
    });
});
