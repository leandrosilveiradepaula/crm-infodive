import { describe, expect, it } from 'vitest';
import { validateDistributorProducts } from '../src/services/DistributorOrderService';

const product = { sku: 'QA-001', quantity: 2, unitPrice: 123.45 };

describe('validação dos itens do formulário do distribuidor', () => {
    it.each([[], Array(9).fill(product), [{ ...product, quantity: 0 }], [{ ...product, quantity: null }], [{ ...product, unitPrice: null }], [{ ...product, unitPrice: -1 }], [{ ...product, unitPrice: Infinity }], [{ ...product, sku: ' ' }], [{ ...product, unitPrice: '' }]].map(rows => ({ rows })))('rejeita pedido parcial ou inválido %#', ({ rows }) => {
        expect(() => validateDistributorProducts(rows)).toThrow();
    });

    it('aceita exatamente oito itens e preserva preço zero confirmado', () => {
        expect(validateDistributorProducts(Array(8).fill({ ...product, unitPrice: 0 }))).toHaveLength(8);
        expect(validateDistributorProducts([{ ...product, unitPrice: 0 }])[0].unitPrice).toBe(0);
    });
});
