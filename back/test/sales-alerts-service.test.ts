import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SalesService } from '../src/services/SalesService';
import type { ScopedOrderRow } from '../src/lib/commercial-read-scope';

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock('../src/lib/supabase/admin', () => ({ createAdminClient }));

const now = new Date('2026-06-15T12:00:00Z');
const ctx = { userId: 'actor', organizationId: 'organization' };
const ownOrder: ScopedOrderRow = {
    id: 'synthetic-order', organization_id: ctx.organizationId, deal_id: 'synthetic-deal',
    status: 'pedido_gerado', total_value: 100, created_by: 'another-creator',
    created_at: '2026-06-12T12:00:00Z', items: [], installments: [],
    deal: { id: 'synthetic-deal', organization_id: ctx.organizationId, owner_id: ctx.userId, title: 'Pedido sintético' },
};

function configureDb(rows: ScopedOrderRow[], role = 'vendedor') {
    const eq = vi.fn();
    const from = vi.fn((table: string) => {
        const query = {
            select: vi.fn(() => query),
            eq: vi.fn((key: string, value: string) => { eq(table, key, value); return query; }),
            in: vi.fn(() => query),
            neq: vi.fn(() => query),
            order: vi.fn(() => query),
            limit: vi.fn(() => query),
            maybeSingle: vi.fn(async () => ({ data: { role, status: 'active', organization_id: ctx.organizationId }, error: null })),
            then: (resolve: (value: unknown) => unknown) => Promise.resolve({
                data: table === 'profiles' ? [{ id: ctx.userId, organization_id: ctx.organizationId, full_name: 'Vendedor sintético' }] : rows,
                count: rows.length, error: null,
            }).then(resolve),
        };
        return query;
    });
    createAdminClient.mockReturnValue({ from } as unknown as SupabaseClient);
    return { eq, from };
}

beforeEach(() => vi.clearAllMocks());

describe('order alerts through the legacy scoped reader', () => {
    it('returns only alerts from the seller opportunity, regardless of order creator', async () => {
        const { eq } = configureDb([ownOrder]);
        const alerts = await SalesService.getSalesAlerts(ctx.userId, ctx.organizationId, now);
        expect(alerts).toMatchObject([{ orderId: ownOrder.id, type: 'faturamento_atrasado', days: 3 }]);
        expect(eq).toHaveBeenCalledWith('sales_orders', 'organization_id', ctx.organizationId);
        expect(eq).toHaveBeenCalledWith('sales_orders', 'deal.owner_id', ctx.userId);
    });

    it.each(['getSalesAlerts', 'getSalesOrders'] as const)('refuses another opportunity owner through %s', async (operation) => {
        configureDb([{ ...ownOrder, created_by: ctx.userId, deal: { ...ownOrder.deal!, owner_id: 'another-owner' } }]);
        await expect(SalesService[operation](ctx.userId, ctx.organizationId)).rejects.toThrow();
    });

    it.each(['getSalesAlerts', 'getSalesOrders'] as const)('refuses another organization through %s', async (operation) => {
        configureDb([{ ...ownOrder, organization_id: 'another-organization' }], 'admin');
        await expect(SalesService[operation](ctx.userId, ctx.organizationId)).rejects.toThrow();
    });

    it.each(['manager', 'support'])('rejects unrecognized role %s before querying orders', async (role) => {
        const { from } = configureDb([ownOrder], role);
        await expect(SalesService.getSalesAlerts(ctx.userId, ctx.organizationId, now)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(from).not.toHaveBeenCalledWith('sales_orders');
    });

    it.each(['admin', 'operacoes'])('allows %s to read alerts across sellers in the organization', async (role) => {
        const { eq } = configureDb([{ ...ownOrder, deal: { ...ownOrder.deal!, owner_id: 'another-owner' } }], role);
        expect(await SalesService.getSalesAlerts(ctx.userId, ctx.organizationId, now)).toHaveLength(1);
        expect(eq).not.toHaveBeenCalledWith('sales_orders', 'deal.owner_id', ctx.userId);
    });

    it('supplies calculated alerts with the order list and none on completed orders', async () => {
        configureDb([ownOrder, { ...ownOrder, id: 'completed-order', status: 'comissao_paga' }]);
        const orders = await SalesService.getSalesOrders(ctx.userId, ctx.organizationId, undefined, now);
        expect(orders[0].alerts).toMatchObject([{ orderId: ownOrder.id, days: 3 }]);
        expect(orders[1].alerts).toEqual([]);
    });
});
