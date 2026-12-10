import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES } from '../src/contracts/order';
import { MAX_OPPORTUNITY_CENTS } from '../src/contracts/opportunity-item';
import { canTransitionOrder, isDraftOrder, nextOrderStatuses, totalOrderItems } from '../src/domain/order';

describe('Order lifecycle (FR-20, AD-18)', () => {
    it('keeps the six legacy statuses in cycle order', () => {
        expect(ORDER_STATUSES).toEqual(['pedido_gerado', 'nf_emitida', 'entregue', 'cliente_pagou', 'distribuidor_pagou', 'comissao_paga']);
    });

    // crm_update_sales_state accepted any status, so skipping ahead stays allowed. Paid commission belongs to Story 9.3.
    it.each([
        ['pedido_gerado', ['nf_emitida', 'entregue', 'cliente_pagou', 'distribuidor_pagou']],
        ['nf_emitida', ['entregue', 'cliente_pagou', 'distribuidor_pagou']],
        ['entregue', ['cliente_pagou', 'distribuidor_pagou']],
        ['cliente_pagou', ['distribuidor_pagou']],
        ['distribuidor_pagou', []],
        ['comissao_paga', []],
    ] as const)('only moves forward from %s', (from, allowed) => {
        expect(nextOrderStatuses(from)).toEqual(allowed);
        for (const to of ORDER_STATUSES) {
            expect(canTransitionOrder(from, to)).toBe((allowed as readonly string[]).includes(to));
        }
    });

    it('treats only an untouched manual Order as a draft', () => {
        expect(isDraftOrder({ is_manual: true, status: 'pedido_gerado' })).toBe(true);
        expect(isDraftOrder({ is_manual: false, status: 'pedido_gerado' })).toBe(false);
        expect(isDraftOrder({ is_manual: true, status: 'nf_emitida' })).toBe(false);
    });

    it('adds up quantity times unit price in cents', () => {
        expect(totalOrderItems([{ quantity: 3, unit_price_cents: 33 }, { quantity: 1, unit_price_cents: 1 }])).toBe(100);
    });

    it('refuses a total above the money limit', () => {
        expect(() => totalOrderItems([{ quantity: 2, unit_price_cents: MAX_OPPORTUNITY_CENTS }]))
            .toThrow('O total do Pedido excede o limite.');
    });
});
