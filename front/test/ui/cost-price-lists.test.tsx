import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CostPriceLists } from '@/components/products/CostPriceLists';

const mocks = vi.hoisted(() => ({ canWrite: false, list: vi.fn() }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (permission: string) => permission === 'costs:read' || mocks.canWrite }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ loading: false, profile: { organization_id: 'synthetic-org' } }) }));
vi.mock('@/api-clients/price-lists', () => ({ getPriceLists: mocks.list, getPriceListItems: vi.fn(), previewPriceListAction: vi.fn(), confirmPriceListAction: vi.fn() }));

describe('cost history read-only access', () => {
    beforeEach(() => {
        mocks.canWrite = false;
        mocks.list.mockResolvedValue({ success: true, total: 1, data: [{ id: 'synthetic-list', name: 'Lista sintética', manufacturer: 'Marca', currency: 'BRL', total_products: 1, created_products: 0, uploaded_at: '2026-12-01T12:00:00Z', file_name: 'lista.csv' }] });
    });
    it('shows history to a read-only user without offering an import action', async () => {
        render(<CostPriceLists />);
        expect((await screen.findAllByText('Lista sintética')).length).toBeGreaterThan(0);
        expect(screen.queryByRole('button', { name: 'Importar tabela' })).not.toBeInTheDocument();
    });
    it('offers import to an authorized admin', async () => {
        mocks.canWrite = true;
        render(<CostPriceLists />);
        expect(await screen.findByRole('button', { name: 'Importar tabela' })).toBeInTheDocument();
    });
    it('shows a real read failure instead of an empty history', async () => {
        mocks.list.mockRejectedValueOnce(new Error('Synthetic failure'));
        render(<CostPriceLists />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível consultar o histórico.');
    });
});
