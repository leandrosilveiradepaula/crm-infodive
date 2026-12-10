import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpportunityRecord, OpportunityStageDefinition } from '@crm/back/contracts/opportunity';
import { PipelineClientPage } from '@/app/(dashboard)/pipeline/client-page';
import { PipelineSettings } from '@/components/settings/PipelineSettings';

const mocks = vi.hoisted(() => ({ get: vi.fn(), stages: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), accounts: vi.fn(),
    permissions: new Set<string>(['deals:read', 'deals:create', 'deals:edit']) }));
vi.mock('@/api-clients/opportunities', () => ({ getOpportunities: mocks.get, getOpportunityStages: mocks.stages,
    createOpportunity: mocks.create, updateOpportunity: mocks.update, deleteOpportunity: mocks.remove }));
vi.mock('@/api-clients/customers', () => ({ getAccounts: mocks.accounts }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (permission: string) => mocks.permissions.has(permission) }) }));

const stages: OpportunityStageDefinition[] = [
    { id: 'qualification', label: 'Qualificação', probability: 30 }, { id: 'proposal', label: 'Proposta', probability: 50 },
    { id: 'negotiation', label: 'Negociação', probability: 75 }, { id: 'won', label: 'Ganho', probability: 100 }, { id: 'lost', label: 'Perdido', probability: 0 },
];
const deal: OpportunityRecord = {
    id: '11111111-1111-4111-8111-111111111111', organization_id: '22222222-2222-4222-8222-222222222222',
    owner_id: '33333333-3333-4333-8333-333333333333', owner_name: 'Vendedor Sintético', account_id: null,
    title: 'Projeto Sintético', company: 'Empresa Sintética', description: '', stage: 'qualification', probability: 30,
    value_cents: 123456, currency: 'BRL', expected_close_date: '2026-12-20', won_at: null, lost_at: null,
    stage_changed_at: '2026-11-01T12:00:00Z', days_in_stage: 39, is_stagnant: true, revision: 1,
    created_at: '2026-11-01T12:00:00Z', updated_at: '2026-11-01T12:00:00Z',
};
describe('opportunities on the new database (Story 6.1)', () => {
    beforeEach(() => {
        vi.clearAllMocks(); mocks.permissions = new Set(['deals:read', 'deals:create', 'deals:edit']);
        mocks.get.mockResolvedValue({ deals: [deal], stages }); mocks.stages.mockResolvedValue(stages); mocks.accounts.mockResolvedValue([]);
    });
    it('shows fixed stages and server stagnation in board and list, and sends period filtering to the server', async () => {
        const user = userEvent.setup(); render(<PipelineClientPage />);
        await screen.findByText('Projeto Sintético');
        expect(screen.getByText('Estagnada · 39 dias na etapa')).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Qualificação' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Visualização em lista' }));
        expect(screen.getByRole('table', { name: 'Oportunidades' })).toHaveTextContent('Estagnada');
        const year = new Date().getFullYear();
        await user.selectOptions(screen.getByLabelText('Período das oportunidades'), `${year}-Q1`);
        await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith({ search: '', quarters: [`${year}-Q1`] }));
    });
    it('moves an open deal using the revision without a caller-controlled probability', async () => {
        const user = userEvent.setup(); mocks.update.mockResolvedValue({ ...deal, stage: 'proposal', revision: 2 });
        render(<PipelineClientPage />); await screen.findByText(deal.title);
        await user.selectOptions(screen.getByLabelText('Etapa de Projeto Sintético'), 'proposal');
        await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(deal.id, { stage: 'proposal', revision: 1 }));
    });
    it('creates with optional Account, refreshes the list without navigation, and never sends ownership or probability', async () => {
        const user = userEvent.setup(); const created = { ...deal, id: '44444444-4444-4444-8444-444444444444', title: 'Novo Projeto' };
        mocks.create.mockResolvedValue(created);
        render(<PipelineClientPage />); await screen.findByText(deal.title);
        await user.click(screen.getByRole('button', { name: 'Nova Oportunidade' }));
        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByLabelText('Título'), 'Novo Projeto');
        await user.type(within(dialog).getByLabelText('Empresa'), 'Empresa Sintética');
        const value = within(dialog).getByLabelText('Valor estimado'); await user.clear(value); await user.type(value, '2500,50');
        mocks.get.mockResolvedValue({ deals: [created, deal], stages });
        await user.click(within(dialog).getByRole('button', { name: 'Salvar oportunidade' }));
        await screen.findByText('Novo Projeto');
        expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ estimated_value: '2500,50', company: 'Empresa Sintética', account_id: null }));
        expect(mocks.create.mock.calls[0][0]).not.toHaveProperty('owner_id');
        expect(mocks.create.mock.calls[0][0]).not.toHaveProperty('probability');
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    it('shows server conflict honestly and gives Operations a read-only screen', async () => {
        const user = userEvent.setup(); mocks.update.mockRejectedValue(new Error('Os dados foram alterados. Atualize e tente novamente.'));
        const view = render(<PipelineClientPage />); await screen.findByText(deal.title);
        await user.selectOptions(screen.getByLabelText('Etapa de Projeto Sintético'), 'proposal');
        expect(await screen.findByRole('alert')).toHaveTextContent('Os dados foram alterados');
        view.unmount(); mocks.permissions = new Set(['deals:read']);
        render(<PipelineClientPage />); await screen.findByText(deal.title);
        expect(screen.queryByRole('button', { name: 'Nova Oportunidade' })).toBeNull();
        expect(screen.queryByLabelText('Etapa de Projeto Sintético')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Ações da oportunidade Projeto Sintético' })).toBeNull();
    });
    it('offers no stage reordering controls in Settings', async () => {
        render(<PipelineSettings />); await screen.findByText('Qualificação · 30%');
        expect(screen.getAllByRole('listitem')).toHaveLength(5);
        expect(screen.queryByRole('button')).toBeNull();
    });
});
