import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrdersTab } from '@/app/(dashboard)/sales/tabs/OrdersTab';
import type { SalesOrder } from '@crm/back/contracts/sales';

vi.mock('@/components/sales/InvoiceUploadModal', () => ({ InvoiceUploadModal: () => null }));
vi.mock('@/components/sales/OrderExpandedDetails', () => ({ OrderExpandedDetails: () => null }));

afterEach(cleanup);

const order: SalesOrder = {
    id: 'synthetic-order', deal_id: 'synthetic-deal', status: 'pedido_gerado', total_value: 100,
    created_by: 'synthetic-actor', created_at: '2020-01-01T12:00:00Z', updated_at: '2020-01-01T12:00:00Z',
    deal: { title: 'Pedido sintético' },
};

function renderOrders(orders: SalesOrder[]) {
    return render(<OrdersTab orders={orders} onStatusUpdate={vi.fn()} onInstallmentUpdate={vi.fn()} onReload={vi.fn()} />);
}

describe('order list server-calculated alerts', () => {
    it('displays exactly the alert supplied by the back', () => {
        renderOrders([{ ...order, alerts: [{
            id: 'server-alert', orderId: order.id, type: 'inatividade', severity: 'low', days: 10,
            message: 'Alerta calculado no servidor.',
        }] }]);
        expect(screen.getByText('Alerta calculado no servidor.')).toBeInTheDocument();
        expect(screen.queryByText(/Pedido aguardando nota fiscal há/)).not.toBeInTheDocument();
    });

    it('does not calculate alerts from old timestamps when the server returns none', () => {
        renderOrders([{ ...order, alerts: [] }]);
        expect(screen.getByText('Pedido sintético')).toBeInTheDocument();
        expect(screen.queryByText(/dias\./)).not.toBeInTheDocument();
    });
});
