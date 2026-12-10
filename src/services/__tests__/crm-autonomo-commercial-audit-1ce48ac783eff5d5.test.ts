import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import { LeadService } from '../LeadService';
import { SalesService } from '../SalesService';
import { convertDealToSalesOrdersAction } from '@/app/(dashboard)/sales/actions';

const mocks = vi.hoisted(() => ({
    rpc: vi.fn(),
    generate: vi.fn(),
    upload: vi.fn(),
    revalidate: vi.fn(),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/commercial-rpc-errors', () => import('../../lib/commercial-rpc-errors'));
vi.mock('@/lib/string-utils', () => import('../../lib/string-utils'));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: vi.fn() }));
vi.mock('@/lib/server-authorization', () => ({
    requirePermission: vi.fn().mockResolvedValue({ userId: 'actor', organizationId: 'org' }),
}));
vi.mock('@/services/DistributorOrderService', () => ({
    DistributorOrderService: { generateIngramHWOrder: mocks.generate },
    DistributorOrderInputError: class extends Error {},
}));
vi.mock('@/services/DocumentService', () => ({ DocumentService: { uploadDocument: mocks.upload } }));
vi.mock('@/lib/invoice-extraction', () => ({ InvoiceExtractionError: class extends Error {} }));
vi.mock('@/lib/storage-upload-intent', () => ({}));

const closure = { success: true, orders: [{ id: 'order' }], won_at: '2026-11-29T12:00:00Z', replayed: false };
const conversion = { success: true, account_id: 'account', contact_id: 'contact', deal_id: 'deal', replayed: false };

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createAdminClient).mockReturnValue({ rpc: mocks.rpc } as unknown as ReturnType<typeof createAdminClient>);
    mocks.generate.mockResolvedValue({ buffer: Buffer.from('synthetic'), fileName: 'order.xlsx' });
    mocks.upload.mockResolvedValue({});
});

describe('recibos atômicos comerciais', () => {
    it.each([
        { ...closure, replayed: undefined },
        { ...closure, replayed: 'false' },
        { ...closure, replayed: 0 },
        { ...closure, orders: [null] },
        { ...closure, orders: [{ id: 42 }] },
        { ...closure, orders: [{ id: ' ' }] },
        { ...closure, orders: [{ id: 'order' }, { id: 'order' }] },
        { ...closure, won_at: 1 },
        { ...closure, won_at: ' ' },
    ])('rejeita recibo de fechamento incompleto ou incoerente (%#)', async receipt => {
        mocks.rpc.mockResolvedValue({ data: receipt, error: null });
        await expect(SalesService.convertDealToSalesOrders('actor', 'org', 'deal', 'evidence'))
            .rejects.toThrow('Fechamento não confirmado.');
        expect(mocks.rpc).toHaveBeenCalledOnce();
    });

    it('não gera nem anexa documento quando o fechamento não informa se é replay', async () => {
        mocks.rpc.mockResolvedValue({ data: { ...closure, replayed: undefined }, error: null });
        const result = await convertDealToSalesOrdersAction('deal', {}, 'evidence');
        expect(result.success).toBe(false);
        expect(mocks.generate).not.toHaveBeenCalled();
        expect(mocks.upload).not.toHaveBeenCalled();
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it('mantém o comportamento de replay e de novo fechamento confirmado', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { ...closure, replayed: true }, error: null });
        const replay = await convertDealToSalesOrdersAction('deal', {}, 'evidence');
        expect(replay).toMatchObject({ success: true, replayed: true });
        expect(mocks.generate).not.toHaveBeenCalled();
        expect(mocks.upload).not.toHaveBeenCalled();

        mocks.rpc.mockResolvedValueOnce({ data: closure, error: null });
        const created = await convertDealToSalesOrdersAction('deal', {}, 'evidence');
        expect(created).toMatchObject({ success: true, replayed: false });
        expect(mocks.generate).toHaveBeenCalledOnce();
        expect(mocks.upload).toHaveBeenCalledOnce();
        expect(mocks.revalidate).toHaveBeenCalledWith('/sales');
        expect(mocks.revalidate).toHaveBeenCalledWith('/pipeline');
    });

    it.each([
        { ...conversion, account_id: {} },
        { ...conversion, contact_id: ' ' },
        { ...conversion, deal_id: 123 },
        { ...conversion, replayed: undefined },
        { ...conversion, replayed: 'true' },
    ])('rejeita conversão de lead sem recibo tipado completo (%#)', async receipt => {
        mocks.rpc.mockResolvedValue({ data: receipt, error: null });
        await expect(LeadService.convertLeadToDeal('actor', 'org', 'lead', {}))
            .rejects.toThrow('Conversão não confirmada.');
    });

    it.each([false, true])('aceita conversão confirmada com replay=%s', async replayed => {
        mocks.rpc.mockResolvedValue({ data: { ...conversion, replayed }, error: null });
        await expect(LeadService.convertLeadToDeal('actor', 'org', 'lead', {}))
            .resolves.toEqual({ ...conversion, replayed });
    });

    it.each([null, {}, 123, ' ', false])('não confirma pedido com identificador inválido (%#)', async id => {
        mocks.rpc.mockResolvedValue({ data: { id }, error: null });
        await expect(SalesService.createSalesOrder('org', { deal_id: 'deal' }, [], 'actor', 'request'))
            .rejects.toThrow('Pedido não confirmado.');
    });

    it('mantém o pedido confirmado e a chave de repetição fornecida', async () => {
        mocks.rpc.mockResolvedValue({ data: { id: 'order' }, error: null });
        const order = { deal_id: 'deal', total_value: 20 };
        const items = [{ product_name: 'Produto', quantity: 2, unit_price: 10 }];
        await expect(SalesService.createSalesOrder('org', order, items, 'actor', 'request'))
            .resolves.toEqual({ id: 'order' });
        expect(mocks.rpc).toHaveBeenCalledWith('crm_create_order_atomic', {
            p_org: 'org', p_actor: 'actor', p_request: 'request', p_order: order, p_items: items,
        });
    });
});
