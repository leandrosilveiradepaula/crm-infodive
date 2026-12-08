import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import { DealService } from '../DealService';
import { SalesService } from '../SalesService';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

// Resolve the Next.js aliases in Vitest using the real implementations.
vi.mock('@/utils/productSorting', () => import('../../utils/productSorting'));
vi.mock('@/lib/string-utils', () => import('../../lib/string-utils'));
vi.mock('@/lib/commercial-rpc-errors', () => import('../../lib/commercial-rpc-errors'));

const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe.each([
    {
        name: 'oportunidade',
        update: () => DealService.updateDeal(ACTOR, ID, ORG, { probability: 50 }),
    },
    {
        name: 'pedido',
        update: () => SalesService.updateSalesOrder(ORG, ID, { payment_status: 'paid' }, ACTOR),
    },
    {
        name: 'parcela',
        update: () => SalesService.updateInstallmentStatus(ORG, ID, 'paid', ACTOR),
    },
])('recibo de atualização de $name', ({ update }) => {
    const receipt = { id: ID, organization_id: ORG };

    function reply(data: unknown, error: unknown = null) {
        const rpc = vi.fn().mockResolvedValue({ data, error });
        vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);
        return rpc;
    }

    it('retorna a linha da entidade solicitada após uma única chamada', async () => {
        const rpc = reply(receipt);
        await expect(update()).resolves.toEqual(receipt);
        expect(rpc).toHaveBeenCalledTimes(1);
    });

    it.each([
        { id: OTHER, organization_id: ORG },
        { id: ID, organization_id: OTHER },
        { id: ID },
        null,
    ])('rejeita recibo ausente ou incompatível (%#)', async (data) => {
        reply(data);
        await expect(update()).rejects.toThrow();
    });

    it('rejeita erro do RPC mesmo com uma linha correspondente', async () => {
        reply(receipt, { message: 'synthetic RPC failure' });
        await expect(update()).rejects.toThrow();
    });
});
