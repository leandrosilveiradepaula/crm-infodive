import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderRecord } from '@crm/back/contracts/order';
import { CommissionRulesTab } from '@/components/goals/tabs/CommissionRulesTab';
import { StatementTab } from '@/components/goals/tabs/StatementTab';

const mocks = vi.hoisted(() => ({
    sellers: vi.fn(), rules: vi.fn(), create: vi.fn(), update: vi.fn(), orders: vi.fn(),
    permissions: new Set<string>(),
}));
vi.mock('@/api-clients/seller-goals', () => ({ listGoalSellers: mocks.sellers }));
vi.mock('@/api-clients/commission-rules', () => ({
    getCommissionRules: mocks.rules, createCommissionRule: mocks.create, updateCommissionRule: mocks.update,
}));
vi.mock('@/api-clients/sales', () => ({ getSalesOrders: mocks.orders }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (permission: string) => mocks.permissions.has(permission) }) }));

const seller = { id: '33333333-3333-4333-8333-333333333333', name: 'Vendedor Sintético' };
const rule = { id: '44444444-4444-4444-8444-444444444444', seller_id: seller.id, category: 'hardware' as const,
    account_classification: 'base' as const, rate_bps: 800, revision: 2 };

beforeEach(() => {
    vi.clearAllMocks();
    mocks.permissions = new Set(['commission_rules:read', 'commission_rules:edit', 'commissions:read']);
    mocks.sellers.mockResolvedValue([seller]);
    mocks.rules.mockResolvedValue([rule]);
});
afterEach(() => cleanup());

describe('commission rules on the new database (Story 9.2)', () => {
    it('edits an existing rate and creates a missing one in basis points', async () => {
        const user = userEvent.setup();
        mocks.update.mockResolvedValue({ ...rule, rate_bps: 950, revision: 3 });
        mocks.create.mockResolvedValue({ ...rule, id: 'new-rule', category: 'software', account_classification: 'new', rate_bps: 750, revision: 0 });
        render(<CommissionRulesTab />);
        await user.click(await screen.findByRole('button', { name: /Vendedor Sintético/ }));

        const existing = screen.getByRole('spinbutton', { name: 'Hardware: comissão de cliente base em porcentagem' });
        expect(existing).toHaveValue(8);
        await user.clear(existing); await user.type(existing, '9.5'); await user.tab();
        expect(mocks.update).toHaveBeenCalledExactlyOnceWith(rule.id, { rate_bps: 950, revision: 2 });

        const missing = screen.getByRole('spinbutton', { name: 'Software: comissão de cliente novo em porcentagem' });
        await user.clear(missing); await user.type(missing, '7.5'); await user.tab();
        expect(mocks.create).toHaveBeenCalledExactlyOnceWith({
            seller_id: seller.id, category: 'software', account_classification: 'new', rate_bps: 750,
        });
    });

    it('does not offer the rules to who cannot read them', () => {
        mocks.permissions.clear();
        render(<CommissionRulesTab />);
        expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão');
        expect(mocks.rules).not.toHaveBeenCalled();
    });
});

const order = (change: Partial<OrderRecord>): OrderRecord => ({
    id: 'o1', deal_id: 'd1', distributor_id: null, status: 'cliente_pagou', next_statuses: [], billing_entity: 'infodive',
    total_cents: 2_000_000, currency: 'BRL', is_manual: false, revision: 1, invoice_number: null, billed_at: null,
    delivered_at: null, created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z',
    deal: { title: 'Projeto Sintético', customer: { name: 'Conta Sintética' } }, seller_name: seller.name,
    commission_cents: 37_920, items: [], installments: [], alerts: [], ...change,
});

describe('commission statement fed by the back (Story 9.2)', () => {
    it('shows the commission of each Order as the server calculated it, without a payment action', async () => {
        mocks.orders.mockResolvedValue([
            order({}),
            order({ id: 'o2', deal: { title: 'Pedido pago', customer: { name: 'Conta Sintética' } }, status: 'comissao_paga', commission_cents: 100 }),
            order({ id: 'o3', deal: null, seller_name: null, commission_cents: null }),
        ]);
        render(<StatementTab />);
        const open = within(await screen.findByRole('row', { name: /Projeto Sintético/ }));
        expect(open.getByText(/379,20/)).toBeInTheDocument();
        expect(open.getByText('Pendente')).toBeInTheDocument();
        expect(screen.getByRole('row', { name: /Pedido pago/ })).toHaveTextContent('Paga');
        expect(screen.queryByText('Pedido avulso')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Ações da comissão/ })).not.toBeInTheDocument();
    });

    it('says the statement could not be loaded instead of showing it empty', async () => {
        mocks.orders.mockRejectedValue(new Error('Serviço indisponível.'));
        render(<StatementTab />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível.');
    });
});
