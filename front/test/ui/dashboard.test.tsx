import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DashboardWorkspace } from '@crm/back/contracts/dashboard';
import { DashboardWorkspaceView } from '@/app/(dashboard)/dashboard/client-page';

const download = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/api-clients/file-download', () => ({ downloadFile: download }));

describe('unified dashboard', () => {
    it('shows only orders and installments when the server returns an operations workspace', () => {
        const workspace: DashboardWorkspace = {
            quarters: ['2027-Q1'],
            commercial: null,
            operations: {
                orders: [{ count: 2, status: 'pedido_gerado', total_cents: 3033, currency: 'BRL' }],
                installments: [{ count: 1, status: 'paid', total_cents: 4321, currency: 'USD' }],
            },
        };
        render(<DashboardWorkspaceView workspace={workspace} selectedQuarter="2027-Q1" />);
        expect(screen.getByRole('heading', { name: 'Painel', level: 1 })).toBeVisible();
        expect(screen.getByRole('combobox', { name: 'Trimestre' })).toHaveValue('2027-Q1');
        expect(within(screen.getByRole('table', { name: 'Pedidos' })).getByRole('row', { name: /Pedido gerado 2 .*30,33/ })).toBeVisible();
        expect(within(screen.getByRole('table', { name: 'Parcelas' })).getByRole('row', { name: /Paga 1 .*43,21/ })).toBeVisible();
        expect(screen.queryByRole('heading', { name: 'Desempenho por vendedor' })).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Tarefas em aberto' })).not.toBeInTheDocument();
    });

    it('requests the CSV for the applied quarter through the server', async () => {
        render(<DashboardWorkspaceView workspace={{ quarters: ['2027-Q1'], commercial: null,
            operations: { orders: [], installments: [] } }} selectedQuarter="2027-Q1" />);
        fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
        expect(download).toHaveBeenCalledWith('/api/crm/dashboard/export',
            { quarters: ['2027-Q1'] }, 'painel.csv', 'Não foi possível exportar o CSV.');
        await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeEnabled());
    });
});
