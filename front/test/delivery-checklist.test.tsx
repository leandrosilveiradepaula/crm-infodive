import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_DELIVERY_CHECKLIST, type DeliveryChecklist } from '@crm/back/contracts/handover';
import { DeliveryChecklistSection } from '@/components/sales/DeliveryChecklistSection';

const api = vi.hoisted(() => ({
    getDeliveryChecklist: vi.fn(), createDeliveryChecklist: vi.fn(), updateDeliveryChecklist: vi.fn(),
    issueAcceptanceTerm: vi.fn(), downloadAcceptanceTerm: vi.fn(),
}));
vi.mock('@/api-clients/delivery', () => api);

const checklist = (change: Partial<DeliveryChecklist> = {}): DeliveryChecklist => ({
    id: 'check-1', responsible_id: 'person-1', responsible_name: 'Pessoa Sintética', status: 'pending',
    checklist: EMPTY_DELIVERY_CHECKLIST, revision: 1, acceptance_term_file_id: null, ...change,
});
const assignees = [{ id: 'person-1', name: 'Pessoa Sintética' }];
const editor = { read: true, create: true, edit: true };
const reader = { read: true, create: false, edit: false };
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('delivery checklist inside the Order (FR-25)', () => {
    it('only creates after a responsible is chosen', async () => {
        api.getDeliveryChecklist.mockResolvedValue({ checklist: null, assignees });
        api.createDeliveryChecklist.mockResolvedValue(checklist());
        const user = userEvent.setup();
        render(<DeliveryChecklistSection orderId="order-1" permissions={editor} />);

        const select = await screen.findByLabelText('Responsável pela entrega');
        expect(button('Criar checklist').disabled).toBe(true);
        await user.selectOptions(select, 'person-1');
        await user.click(button('Criar checklist'));

        expect(api.createDeliveryChecklist).toHaveBeenCalledWith('order-1', 'person-1');
        expect(await screen.findByRole('button', { name: 'Emitir termo de aceite' })).toBeTruthy();
    });

    it('saves the steps before allowing a term to be issued', async () => {
        api.getDeliveryChecklist.mockResolvedValue({ checklist: checklist(), assignees });
        api.updateDeliveryChecklist.mockResolvedValue(checklist({
            status: 'in_progress', revision: 2, checklist: { ...EMPTY_DELIVERY_CHECKLIST, licenses_generated: true },
        }));
        api.issueAcceptanceTerm.mockResolvedValue(checklist({ revision: 3, acceptance_term_file_id: 'file-1' }));
        const user = userEvent.setup();
        render(<DeliveryChecklistSection orderId="order-1" permissions={editor} />);

        await user.click(await screen.findByRole('checkbox', { name: 'Licenças Geradas' }));
        expect(button('Emitir termo de aceite').disabled).toBe(true);
        await user.click(button('Salvar checklist'));
        expect(api.updateDeliveryChecklist).toHaveBeenCalledWith('order-1', {
            responsible_id: 'person-1', revision: 1,
            checklist: { ...EMPTY_DELIVERY_CHECKLIST, licenses_generated: true },
        });

        await waitFor(() => expect(button('Emitir termo de aceite').disabled).toBe(false));
        await user.click(button('Emitir termo de aceite'));
        expect(api.issueAcceptanceTerm).toHaveBeenCalledWith('order-1', 2);
        expect(await screen.findByRole('button', { name: 'Baixar termo de aceite' })).toBeTruthy();
    });

    it('gives a reader only the download of the issued term', async () => {
        api.getDeliveryChecklist.mockResolvedValue({ checklist: checklist({ acceptance_term_file_id: 'file-1' }), assignees: [] });
        api.downloadAcceptanceTerm.mockResolvedValue(undefined);
        const user = userEvent.setup();
        render(<DeliveryChecklistSection orderId="order-1" permissions={reader} />);

        await user.click(await screen.findByRole('button', { name: 'Baixar termo de aceite' }));
        expect(api.downloadAcceptanceTerm).toHaveBeenCalledWith('order-1');
        expect(screen.getAllByRole('button')).toHaveLength(1);
        expect(screen.queryByRole('combobox')).toBeNull();
        expect(screen.getByText(/Pessoa Sintética/)).toBeTruthy();
    });

    it('shows the server reason when saving fails and reloads on request', async () => {
        api.getDeliveryChecklist.mockResolvedValue({ checklist: checklist(), assignees });
        api.updateDeliveryChecklist.mockRejectedValue(new Error('O registro foi alterado por outra pessoa.'));
        const user = userEvent.setup();
        render(<DeliveryChecklistSection orderId="order-1" permissions={editor} />);

        await user.click(await screen.findByRole('checkbox', { name: 'Licenças Geradas' }));
        await user.click(button('Salvar checklist'));
        expect((await screen.findByRole('alert')).textContent).toBe('O registro foi alterado por outra pessoa.');
        await user.click(button('Recarregar checklist'));
        await waitFor(() => expect(api.getDeliveryChecklist).toHaveBeenCalledTimes(2));
    });
});
