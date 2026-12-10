import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivitiesClientPage } from '@/app/(dashboard)/activities/client-page';
import type { Activity } from '@crm/back/contracts/activity';

const api = vi.hoisted(() => ({
    getActivities: vi.fn(),
    getActivityLinks: vi.fn(),
    createActivity: vi.fn(),
    updateActivity: vi.fn(),
    deleteActivity: vi.fn(),
    getSuggestions: vi.fn(),
    refreshSuggestions: vi.fn(),
    acceptSuggestion: vi.fn(),
    dismissSuggestion: vi.fn(),
}));
vi.mock('@/api-clients/activities', () => api);

const leadId = '22222222-2222-4222-8222-222222222222';
const dealId = '33333333-3333-4333-8333-333333333333';
const now = new Date();
const scheduledDate = new Date(now.getFullYear(), now.getMonth(), 10);
const task: Activity = {
    id: '44444444-4444-4444-8444-444444444444', title: 'Retorno ao cliente sintético',
    type: 'call', status: 'pending', priority: 'medium', assignedTo: '55555555-5555-4555-8555-555555555555',
    ownerName: 'Pessoa sintética', dueDate: scheduledDate.toLocaleDateString('sv-SE'),
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
};

describe('Activities workspace', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        api.getActivities.mockResolvedValue([task]);
        api.getActivityLinks.mockResolvedValue({
            leads: [{ id: leadId, title: 'Lead sintético' }],
            opportunities: [{ id: dealId, title: 'Oportunidade sintética' }],
        });
        api.getSuggestions.mockResolvedValue({ suggestions: [], canManage: true });
    });

    afterEach(() => vi.restoreAllMocks());

    it('uses the same activity scope in list and calendar and keeps a failed deletion visible', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        api.deleteActivity.mockRejectedValueOnce(new Error('Falha sintética ao excluir.'));
        render(<ActivitiesClientPage />);

        expect(await screen.findByText(task.title)).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Visualização em calendário' }));
        const calendarEntry = screen.getByRole('button', { name: task.title });
        fireEvent.click(calendarEntry);
        const dialog = await screen.findByRole('dialog', { name: 'Editar atividade' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir' }));
        expect(await within(dialog).findByRole('alert')).toHaveTextContent('Falha sintética ao excluir.');
        expect(api.deleteActivity).toHaveBeenCalledWith(task.id);

        api.getActivities.mockResolvedValue([]);
        api.deleteActivity.mockResolvedValue(undefined);
        fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(screen.queryByRole('button', { name: task.title })).not.toBeInTheDocument();
    });

    it('supports standalone tasks and submits only the selected relationship', async () => {
        api.createActivity.mockResolvedValue(task);
        render(<ActivitiesClientPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Nova Atividade' }));
        const dialog = await screen.findByRole('dialog', { name: 'Nova atividade' });
        const link = within(dialog).getByLabelText('Vínculo');
        expect(link).toHaveValue('');
        await within(dialog).findByRole('option', { name: 'Lead sintético' });

        fireEvent.change(within(dialog).getByLabelText('Título'), { target: { value: 'Agendar reunião sintética' } });
        fireEvent.change(link, { target: { value: `lead:${leadId}` } });
        fireEvent.change(link, { target: { value: `deal:${dealId}` } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Criar atividade' }));
        await waitFor(() => expect(api.createActivity).toHaveBeenCalledWith(expect.objectContaining({
            title: 'Agendar reunião sintética', leadId: null, dealId,
        })));
    });
});
