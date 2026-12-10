import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrmApiError } from '../src/contracts/api-rpc';

const mocks = vi.hoisted(() => ({ session: vi.fn(), alerts: vi.fn(), orders: vi.fn() }));
vi.mock('../src/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('../src/services/SalesService', () => ({ SalesService: {
    getSalesAlerts: mocks.alerts, getSalesOrders: mocks.orders,
} }));
import { handleSalesApi } from '../src/api/sales';

const ctx = { userId: 'synthetic-actor', organizationId: 'synthetic-organization' };
function request(op: string, args: unknown[] = []) {
    return new Request('http://localhost/api/crm/sales', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, args }),
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue(ctx);
});

describe('sales alert and order list RPC reads', () => {
    it('delivers calculated alerts using the server session and no write Origin', async () => {
        const alerts = [{ id: 'synthetic-alert', orderId: 'synthetic-order', message: 'Alerta sintético.' }];
        mocks.alerts.mockResolvedValue(alerts);
        const response = await handleSalesApi(request('getSalesAlerts'));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true, data: alerts });
        expect(mocks.alerts).toHaveBeenCalledWith(ctx.userId, ctx.organizationId);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
    });

    it('delivers order alerts with the existing list response', async () => {
        const orders = [{ id: 'synthetic-order', alerts: [{ id: 'synthetic-alert' }] }];
        mocks.orders.mockResolvedValue(orders);
        const response = await handleSalesApi(request('getSalesOrders'));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true, data: { success: true, data: orders } });
        expect(mocks.orders).toHaveBeenCalledWith(ctx.userId, ctx.organizationId, undefined);
    });

    it.each([
        ['getSalesAlerts', [{ organizationId: 'another-organization' }]],
        ['getSalesAlerts', ['unexpected']],
        ['getSalesOrders', ['invalid-id']],
        ['getSalesOrders', [undefined, { role: 'admin' }]],
    ] as const)('rejects invalid arguments to %s before reading the session', async (op, args) => {
        const response = await handleSalesApi(request(op, [...args]));
        expect(response.status).toBe(400);
        expect((await response.json()).error.code).toBe('CRM_VALIDATION');
        expect(mocks.session).not.toHaveBeenCalled();
    });

    it.each(['getSalesAlerts', 'getSalesOrders'])('preserves authorization errors for %s instead of reporting success', async (op) => {
        mocks.alerts.mockRejectedValue(new CrmApiError('CRM_FORBIDDEN'));
        mocks.orders.mockRejectedValue(new CrmApiError('CRM_FORBIDDEN'));
        const response = await handleSalesApi(request(op));
        expect(response.status).toBe(403);
        expect((await response.json()).error.code).toBe('CRM_FORBIDDEN');
    });
});
