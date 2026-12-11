import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommissionsTab } from '@/app/(dashboard)/sales/tabs/CommissionsTab';
import { OrdersTab } from '@/app/(dashboard)/sales/tabs/OrdersTab';
import type { OrderRecord } from '@crm/back/contracts/order';

const getInvoiceDownloadUrl = vi.hoisted(() => vi.fn(async () => 'https://bucket.test/nfe'));
vi.mock('@/api-clients/sales', () => ({ getInvoiceDownloadUrl }));
vi.mock('@/components/sales/InvoiceUploadModal', () => ({ InvoiceUploadModal: () => null }));
vi.mock('@/components/sales/OrderExpandedDetails', () => ({ OrderExpandedDetails: () => null }));

afterEach(cleanup);

const order: OrderRecord = {
    id: 'synthetic-order', deal_id: 'synthetic-deal', distributor_id: null, status: 'nf_emitida',
    next_statuses: ['entregue', 'cliente_pagou', 'distribuidor_pagou'], billing_entity: 'infodive',
    total_cents: 12_345, currency: 'BRL', is_manual: false, revision: 2, billed_at: null, delivered_at: null,
    created_at: '2020-01-01T12:00:00Z', updated_at: '2020-01-01T12:00:00Z', invoice_number: null,
    deal: { title: 'Pedido sintético', customer: { name: 'Conta sintética' } }, seller_name: 'Vendedor sintético', commission_cents: 37_920,
    items: [], installments: [], alerts: [],
};

function renderOrders(orders: OrderRecord[], canEdit = true, onStatusUpdate = vi.fn()) {
    render(<OrdersTab orders={orders} canEdit={canEdit} onStatusUpdate={onStatusUpdate} canEditInstallments={canEdit} onReload={vi.fn()} />);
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

describe('invoice actions of an order', () => {
    async function openActions() {
        const user = userEvent.setup();
        await user.click(screen.getByRole('button', { name: 'Ações do pedido Pedido sintético' }));
        await screen.findByRole('menuitem', { name: 'Ver Parcelas/Detalhes' });
        return user;
    }

    it('offers the upload only while the order has no invoice', async () => {
        renderOrders([order]);
        await openActions();
        expect(screen.getByRole('menuitem', { name: 'Upload de NF' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: 'Ver nota fiscal' })).not.toBeInTheDocument();
    });

    it('lets who can only read open the attached invoice', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        renderOrders([{ ...order, invoice_number: '45001' }], false);
        const user = await openActions();
        expect(screen.queryByRole('menuitem', { name: 'Upload de NF' })).not.toBeInTheDocument();
        await user.click(screen.getByRole('menuitem', { name: 'Ver nota fiscal' }));
        await waitFor(() => expect(open).toHaveBeenCalledWith('https://bucket.test/nfe', '_blank', 'noopener'));
        expect(getInvoiceDownloadUrl).toHaveBeenCalledWith('synthetic-order');
        open.mockRestore();
    });
});

describe('commissions tab while commission payment is not rebuilt', () => {
    it('shows status, total and the commission from the back, and offers no payment action', () => {
        render(<CommissionsTab orders={[order]} />);
        expect(screen.getByRole('status')).toHaveTextContent('pagamento de comissão está sendo refeito');
        expect(screen.getByText(/379,20/)).toBeInTheDocument();
        expect(screen.getByText('Pendente')).toBeInTheDocument();
        expect(screen.getByText(/123,45/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Ações da comissão/ })).not.toBeInTheDocument();
    });
});
