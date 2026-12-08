import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import { DealService } from '../DealService';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/utils/productSorting', () => import('../../utils/productSorting'));
vi.mock('@/lib/string-utils', () => import('../../lib/string-utils'));
vi.mock('@/lib/commercial-rpc-errors', () => import('../../lib/commercial-rpc-errors'));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const deal = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const catalogId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function database() {
    const rpc = vi.fn(async (_procedure: string, args: { p_payload: Record<string, unknown>[] }) => {
        const items = args.p_payload.map((payload) => ({ ...payload, id: 'persisted-item' }));
        return { data: { success: true, processed: items.length, items }, error: null };
    });
    const query = {
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [{ id: catalogId }], error: null }),
    };
    const from = vi.fn().mockReturnValue(query);
    vi.mocked(createAdminClient).mockReturnValue({ from, rpc } as unknown as ReturnType<typeof createAdminClient>);
    return { rpc, query };
}

describe('inclusão de produtos na oportunidade', () => {
    it('preserva os campos do catálogo usados na proposta e a posição zero', async () => {
        const { rpc, query } = database();
        const product = {
            product_id: catalogId, name: 'Licença', unit_price: 125.5, quantity: 2, cost: 100,
            duration: 12, duration_unit: 'meses', show_sku_on_proposal: false, display_order: 0,
        };

        await expect(DealService.bulkAddDealProducts(actor, deal, org, [product])).resolves.toMatchObject([product]);
        expect(query.eq).toHaveBeenCalledWith('organization_id', org);
        expect(rpc).toHaveBeenCalledExactlyOnceWith('crm_mutate_deal_products', expect.objectContaining({
            p_org: org, p_actor: actor, p_deal: deal, p_mode: 'add',
            p_payload: [expect.objectContaining(product)],
        }));
    });

    it('preserva zero e converte somente números completos sem recalcular valores ou câmbio', async () => {
        database();
        await expect(DealService.bulkAddDealProducts(actor, deal, org, [{
            name: 'Importado', unit_price: '0', price: 500, quantity: '2', cost: '10.25',
            margin: '-2.5', is_usd: true, usd_cost: 2, exchange_rate: 5.125, present_in_usd: true,
        }])).resolves.toMatchObject([{
            unit_price: 0, quantity: 2, cost: 10.25, margin: -2.5,
            is_usd: true, usd_cost: 2, exchange_rate: 5.125, present_in_usd: true,
        }]);
    });

    it.each([
        { unit_price: 'R$ 1.234,56' },
        { quantity: '2 itens' },
        { cost: 'invalido' },
        { margin: Infinity },
    ])('rejeita o lote inteiro antes da mutação quando um produto tem valor inválido (%#)', async (invalidFields) => {
        const { rpc } = database();
        await expect(DealService.bulkAddDealProducts(actor, deal, org, [
            { name: 'Válido', unit_price: 10 }, { name: 'Inválido', ...invalidFields },
        ])).rejects.toThrow('Revise os valores numéricos dos produtos.');
        expect(rpc).not.toHaveBeenCalled();
    });

    it('rejeita NaN na inclusão unitária antes que vire zero no payload', async () => {
        const { rpc } = database();
        await expect(DealService.addDealProduct(actor, deal, org, { name: 'Licença', unit_price: NaN }))
            .rejects.toThrow('Revise os valores numéricos dos produtos.');
        expect(rpc).not.toHaveBeenCalled();
    });
});
