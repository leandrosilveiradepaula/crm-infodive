import { describe, expect, it } from 'vitest';
import { saleCancellationRefusal, type SaleCancellationCheck } from '../src/domain/sale-cancellation';

const allowed: SaleCancellationCheck = {
    enabledByOrganization: true, isAdmin: true, stage: 'won', alreadyCancelled: false, reason: 'Ganhei por engano',
    orderStatuses: ['pedido_gerado', 'nf_emitida'], receivedCents: [0, 0],
};

describe('sale cancellation rule (FR-43, D2)', () => {
    it('allows an Admin to cancel a won sale with a reason when no customer payment exists', () => {
        expect(saleCancellationRefusal(allowed)).toBeNull();
    });

    it('refuses while the organization keeps the option off, which is the default', () => {
        expect(saleCancellationRefusal({ ...allowed, enabledByOrganization: false }))
            .toEqual({ code: 'CRM_FORBIDDEN', message: 'O cancelamento de venda está desligado nas Configurações.' });
    });

    it('lets only the Admin cancel', () => {
        expect(saleCancellationRefusal({ ...allowed, isAdmin: false })?.code).toBe('CRM_FORBIDDEN');
    });

    it('requires a non-blank reason of at most 500 characters', () => {
        expect(saleCancellationRefusal({ ...allowed, reason: '   ' })?.code).toBe('CRM_VALIDATION');
        expect(saleCancellationRefusal({ ...allowed, reason: 'x'.repeat(501) })?.code).toBe('CRM_VALIDATION');
        expect(saleCancellationRefusal({ ...allowed, reason: 'x'.repeat(500) })).toBeNull();
    });

    it('only cancels a won sale that is not cancelled yet', () => {
        expect(saleCancellationRefusal({ ...allowed, stage: 'negotiation' })?.code).toBe('CRM_CONFLICT');
        expect(saleCancellationRefusal({ ...allowed, alreadyCancelled: true })?.code).toBe('CRM_CONFLICT');
    });

    it.each([
        ['a paid Order', { orderStatuses: ['pedido_gerado', 'cliente_pagou'] as const, receivedCents: [0] }],
        ['a distributor-paid Order', { orderStatuses: ['distribuidor_pagou'] as const, receivedCents: [0] }],
        ['a commission-paid Order', { orderStatuses: ['comissao_paga'] as const, receivedCents: [0] }],
        ['a partial installment payment', { orderStatuses: ['nf_emitida'] as const, receivedCents: [0, 1] }],
    ])('refuses a sale with %s', (_label, payment) => {
        expect(saleCancellationRefusal({ ...allowed, ...payment })).toEqual({
            code: 'CRM_CONFLICT', message: 'Venda que o cliente já pagou, mesmo em parte, não pode ser cancelada.',
        });
    });
});
