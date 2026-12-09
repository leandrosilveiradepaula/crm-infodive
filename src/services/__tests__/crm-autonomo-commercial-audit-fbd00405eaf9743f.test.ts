import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import { ProductService } from '../ProductService';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const product = { name: 'Produto sintético', brand: 'Marca', sku: 'SKU-TESTE' };
const original = { ...product, id: ID, organization_id: ORG };

function database(rejection: unknown, duplicate: boolean) {
    const failing = {
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockRejectedValue(rejection),
        maybeSingle: vi.fn().mockRejectedValue(rejection),
    };
    const read = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: original, error: null }),
    };
    const queries = duplicate ? [read, failing] : [failing];
    let nextQuery = 0;
    const from = vi.fn((table: string) => {
        const query = queries[nextQuery++];
        if (!query) throw new Error(`Unexpected query: ${table}`);
        return query;
    });
    vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>);
    return { from, failing, read };
}

describe.each([
    {
        name: 'criação',
        duplicate: false,
        write: () => ProductService.createProduct(ACTOR, ORG, product),
        generic: 'Não foi possível salvar o produto.',
        duplicateError: 'Este SKU já está cadastrado.',
    },
    {
        name: 'atualização',
        duplicate: false,
        write: () => ProductService.updateProduct(ACTOR, ID, ORG, { name: product.name }),
        generic: 'Não foi possível atualizar o produto.',
        duplicateError: 'Este SKU já está cadastrado.',
    },
    {
        name: 'duplicação',
        duplicate: true,
        write: () => ProductService.duplicateProduct(ACTOR, ORG, ID),
        generic: 'Não foi possível duplicar o produto.',
        duplicateError: 'Erro ao gerar SKU único para a cópia. Tente novamente.',
    },
])('tratamento de erro na $name de produto', ({ duplicate, write, generic, duplicateError }) => {
    it.each([
        { label: 'mensagem numérica', rejection: { message: 42 } },
        { label: 'mensagem objeto', rejection: { message: { detail: 'falha sintética' } } },
        { label: 'rejeição nula', rejection: null },
    ])('retorna o erro genérico para $label', async ({ rejection }) => {
        const { from } = database(rejection, duplicate);
        await expect(write()).resolves.toEqual({ success: false, error: generic });
        expect(from.mock.calls).toEqual(duplicate ? [['products'], ['products']] : [['products']]);
    });

    it.each([
        { label: 'código duplicado com mensagem não textual', rejection: { code: '23505', message: 42 } },
        { label: 'nome da restrição na mensagem', rejection: { message: 'violates products_sku_key' } },
    ])('preserva o erro de SKU para $label', async ({ rejection }) => {
        const { from } = database(rejection, duplicate);
        await expect(write()).resolves.toEqual({ success: false, error: duplicateError });
        expect(from.mock.calls).toEqual(duplicate ? [['products'], ['products']] : [['products']]);
    });
});
