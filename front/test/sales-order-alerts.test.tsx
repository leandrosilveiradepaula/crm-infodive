import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommissionsTab } from '@/app/(dashboard)/sales/tabs/CommissionsTab';
import { OrdersTab } from '@/app/(dashboard)/sales/tabs/OrdersTab';
import type { OrderRecord } from '@crm/back/contracts/order';

vi.mock('@/components/sales/InvoiceUploadModal', () => ({ InvoiceUploadModal: () => null }));
vi.mock('@/components/sales/OrderExpandedDetails', () => ({ OrderExpandedDetails: () => null }));

afterEach(cleanup);

const order: OrderRecord = {
    id: 'synthetic-order', deal_id: 'synthetic-deal', distributor_id: null, status: 'nf_emitida',
    next_statuses: ['entregue', 'cliente_pagou', 'distribuidor_pagou'], billing_entity: 'infodive',
    total_cents: 12_345, currency: 'BRL', is_manual: false, revision: 2, billed_at: null, delivered_at: null,
    created_at: '2020-01-01T12:00:00Z', updated_at: '2020-01-01T12:00:00Z',
    deal: { title: 'Pedido sintético', customer: { name: 'Conta sintética' } }, seller_name: 'Vendedor sintético',
    items: [], installments: [], alerts: [],
};

function renderOrders(orders: OrderRecord[], canEdit = true, onStatusUpdate = vi.fn()) {
    render(<OrdersTab orders={orders} canEdit={canEdit} onStatusUpdate={onStatusUpdate} onInstallmentUpdate={vi.fn()} onReload={vi.fn()} />);
    return onStatusUpdate;
}

describe('order list', () => {
    it('displays exactly the alert supplied by the back', () => {
        renderOrders([{ ...order, alerts: [{
            id: 'server-alert', orderId: order.id, type: 'inatividade', severity: 'low', days: 10,
            message: 'Alerta calculado no servidor.',
        }] }]);
        expect(screen.getByText('Alerta calculado no servidor.')).toBeInTheDocument();
        expect(screen.queryByText(/Pedido aguardando nota fiscal há/)).not.toBeInTheDocument();
    });

    it('does not calculate alerts from old timestamps when the server returns none', () => {
        renderOrders([order]);
        expect(screen.getByText('Pedido sintético')).toBeInTheDocument();
        expect(screen.queryByText(/dias\./)).not.toBeInTheDocument();
    });

    it('offers the next status allowed by the back', () => {
        const onStatusUpdate = renderOrders([order]);
        fireEvent.click(screen.getByRole('button', { name: /Mudar para Entregue/ }));
        expect(onStatusUpdate).toHaveBeenCalledWith(order, 'entregue');
    });

    it('offers no status change to who can only read', () => {
        renderOrders([order], false);
        expect(screen.queryByRole('button', { name: /Mudar para/ })).not.toBeInTheDocument();
    });
});

describe('commissions tab while commission payment is not rebuilt', () => {
    it('shows status and total, says when calculation returns and offers no payment action', () => {
        render(<CommissionsTab orders={[order]} />);
        expect(screen.getByRole('status')).toHaveTextContent('9.2 e 9.3');
        expect(screen.getByText('Pendente')).toBeInTheDocument();
        expect(screen.getByText(/123,45/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Ações da comissão/ })).not.toBeInTheDocument();
    });
});
