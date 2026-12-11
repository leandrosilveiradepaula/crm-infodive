import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createIngramOrderApi } from '../src/api/ingram-order';
import type { Actor, ActorTransaction } from '../src/db/actor';
import { createDistributorOrderService } from '../src/services/DistributorOrderService';

const repos = vi.hoisted(() => ({
    listOrders: vi.fn(), findOpportunity: vi.fn(), findAccountById: vi.fn(), findOrganization: vi.fn(),
}));
vi.mock('../src/repositories/sales-orders-repository', () => ({ listOrders: repos.listOrders }));
vi.mock('../src/repositories/opportunities-repository', () => ({ findOpportunity: repos.findOpportunity }));
vi.mock('../src/repositories/accounts-repository', () => ({ findAccountById: repos.findAccountById }));
vi.mock('../src/repositories/organizations-repository', () => ({ findOrganization: repos.findOrganization }));

const id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const tx = {} as ActorTransaction;
const actor = {
    userId: '11111111-1111-4111-8111-111111111111',
    organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    role: 'operacoes',
} as Actor;
const request = (body: unknown = { order_id: id }) => new Request('http://localhost/api/crm/sales/ingram-order', {
    method: 'POST', body: JSON.stringify(body),
});
const service = createDistributorOrderService({ runWithActor: async (_actor, work) => work(tx) });
const endpoint = (role: Actor['role'] = actor.role) =>
    createIngramOrderApi({ requestActor: async () => ({ ...actor, role }), service });

function setOrder(size: number) {
    repos.listOrders.mockResolvedValue([{
        id, deal_id: 'deal', customer_name: 'Cliente teste',
        items: Array.from({ length: size }, (_, index) => ({
            sku: `SKU-${index + 1}`, name: 'Item de teste', quantity: 3, unit_price_cents: 12345,
        })),
    }]);
}

describe('formulário Ingram do Pedido', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        setOrder(8);
        repos.findOpportunity.mockResolvedValue({ account_id: 'account', billing_type: 'direct' });
        repos.findAccountById.mockResolvedValue({ name: 'Cliente teste', contacts: [{ name: 'Contato teste', is_primary: true }] });
        repos.findOrganization.mockResolvedValue({ name: 'Revenda teste' });
    });

    it.each([
        { billingType: 'direct', marker: 'C29', unit: 'D39', total: 'E39', otherUnit: 'F39' },
        { billingType: 'indirect', marker: 'E29', unit: 'F39', total: 'G39', otherUnit: 'D39' },
    ])('fills the actual template for $billingType', async ({ billingType, marker, unit, total, otherUnit }) => {
        repos.findOpportunity.mockResolvedValue({ account_id: 'account', billing_type: billingType });
        const response = await endpoint()(request());
        expect(response.status).toBe(200);
        expect(response.headers.get('content-disposition')).toContain('Pedido_Ingram_bbbbbbbb.xlsx');
        expect(repos.listOrders).toHaveBeenCalledWith(tx, { id });
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(await response.arrayBuffer());
        const sheet = workbook.getWorksheet('Pedido HW')!;
        expect(sheet.getCell('C9').value).toBe('Revenda teste');
        expect(sheet.getCell('C14').value).toBe('Cliente teste');
        expect(sheet.getCell('C20').value).toBe('Contato teste');
        expect(sheet.getCell('C11').value).toBe('bbbbbbbb');
        expect(sheet.getCell('E26').value).toBeNull();
        expect(sheet.getCell('B34').value).toBeNull();
        expect(sheet.getCell(marker).value).toBe('X');
        expect(sheet.getCell('B39').value).toBe('SKU-1');
        expect(sheet.getCell('C39').value).toBe(3);
        expect(sheet.getCell(unit).value).toBe(123.45);
        expect(sheet.getCell(total).value).toBe(370.35);
        expect(sheet.getCell(`${total[0]}47`).result).toBe(2962.8);
        expect(sheet.getCell(otherUnit).value).toBeNull();
        expect(sheet.getCell('B46').value).toBe('SKU-8');
    });

    it('refuses more than eight items with the template limit message', async () => {
        setOrder(9);
        const response = await endpoint()(request());
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({
            ok: false, error: { code: 'CRM_VALIDATION', message: expect.stringContaining('1 a 8 itens') },
        });
    });

    it('does not allow a seller to export an order', async () => {
        const response = await endpoint('vendedor')(request());
        expect(response.status).toBe(403);
        expect(repos.listOrders).not.toHaveBeenCalled();
    });

    it('rejects replacement items supplied by the client', async () => {
        const response = await endpoint('admin')(request({ order_id: id, items: [] }));
        expect(response.status).toBe(400);
        expect(repos.listOrders).not.toHaveBeenCalled();
    });
});
