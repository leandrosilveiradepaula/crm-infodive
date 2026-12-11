import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpportunityRecord } from '@crm/back/contracts/opportunity';
import { WinOpportunityDialog } from '../src/components/pipeline/WinOpportunityDialog';

const api = vi.hoisted(() => ({
    listOpportunityItems: vi.fn(), listProposals: vi.fn(), uploadClosingEvidence: vi.fn(), winOpportunity: vi.fn(),
}));
vi.mock('@/api-clients/opportunities', () => ({
    listOpportunityItems: api.listOpportunityItems, uploadClosingEvidence: api.uploadClosingEvidence, winOpportunity: api.winOpportunity,
}));
vi.mock('@/api-clients/proposals', () => ({ listProposals: api.listProposals }));

const item = (id: string, name: string, over: object = {}) => ({ id, name, is_optional: false, parent_id: null, purchased: false, ...over });

describe('win dialog optional Items (Story 6.8)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.listProposals.mockResolvedValue([]);
        api.uploadClosingEvidence.mockResolvedValue({ id: 'file-1' });
        api.winOpportunity.mockResolvedValue({});
        api.listOpportunityItems.mockResolvedValue({ items: [
            item('base', 'Servidor sintético'), item('opt', 'Garantia estendida', { is_optional: true }),
            item('opt-child', 'Filho da garantia', { is_optional: true, parent_id: 'opt' }),
        ] });
    });

    it('lists only top-level optional Items and sends the ones the Seller marks', async () => {
        const user = userEvent.setup();
        render(<WinOpportunityDialog deal={{ id: 'deal-1', title: 'Venda sintética', revision: 3 } as OpportunityRecord}
            onClose={vi.fn()} onSettled={vi.fn()} />);
        const box = await screen.findByRole('checkbox', { name: 'Garantia estendida' });
        expect(screen.queryByRole('checkbox', { name: 'Filho da garantia' })).toBeNull();
        expect(screen.queryByRole('checkbox', { name: 'Servidor sintético' })).toBeNull();
        await user.click(box);
        await user.selectOptions(screen.getByLabelText('Tipo de faturamento'), 'direct');
        await user.upload(screen.getByLabelText('Arquivo da evidência'), new File(['x'], 'oc.pdf', { type: 'application/pdf' }));
        await user.click(screen.getByRole('button', { name: 'Confirmar ganho' }));
        await waitFor(() => expect(api.winOpportunity).toHaveBeenCalledTimes(1));
        expect(api.winOpportunity.mock.calls[0][1]).toMatchObject({ purchased_optional_item_ids: ['opt'], billing_type: 'direct' });
    });
});
