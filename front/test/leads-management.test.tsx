import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lead } from '@crm/back/contracts/lead';
import { LeadsClientPage } from '@/app/(dashboard)/leads/client-page';

const mocks = vi.hoisted(() => ({
    getLeads: vi.fn(),
    createLead: vi.fn(),
    updateLead: vi.fn(),
    deleteLead: vi.fn(),
    convertLead: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    permissions: new Set<string>(['leads:read', 'leads:create', 'leads:edit', 'leads:delete']),
}));

vi.mock('@/api-clients/leads', () => ({
    getLeads: mocks.getLeads,
    createLead: mocks.createLead,
    updateLead: mocks.updateLead,
    deleteLead: mocks.deleteLead,
    convertLead: mocks.convertLead,
}));

vi.mock('@/hooks/usePermissions', () => ({
    usePermissions: () => ({
        can: (permission: string) => mocks.permissions.has(permission),
    }),
}));

vi.mock('sonner', () => ({
    toast: {
        success: mocks.toastSuccess,
        error: mocks.toastError,
    },
}));

const ORG = '22222222-2222-4222-8222-222222222222';
const OWNER = '11111111-1111-4111-8111-111111111111';

const existingLead: Lead = {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    organization_id: ORG,
    owner_id: OWNER,
    company: 'Empresa Inicial',
    contact_name: 'Ana Inicial',
    email: 'ana@example.invalid',
    phone: '(11) 98888-1111',
    status: 'Novo',
    interest: 'Servidores IBM Power',
    created_at: '2026-12-09T12:00:00.000Z',
    updated_at: '2026-12-09T12:00:00.000Z',
};

const convertedLead: Lead = {
    ...existingLead,
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    company: 'Empresa Convertida',
    contact_name: 'Carlos Convertido',
    email: 'carlos@example.invalid',
    status: 'Convertido',
};

describe('Leads management UI (Story 5.4)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.permissions = new Set(['leads:read', 'leads:create', 'leads:edit', 'leads:delete']);
        mocks.getLeads.mockResolvedValue([existingLead, convertedLead]);
    });

    it('creates a lead and updates the list immediately without reloading the page', async () => {
        const createdLead: Lead = {
            ...existingLead,
            id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            company: 'Nova Empresa',
            contact_name: 'Bruno Novo',
            email: 'bruno@example.invalid',
            phone: '(11) 97777-2222',
            status: 'Novo',
        };
        mocks.createLead.mockResolvedValue(createdLead);

        const user = userEvent.setup();
        render(<LeadsClientPage />);

        await screen.findByText('Ana Inicial');
        expect(mocks.getLeads).toHaveBeenCalledTimes(1);

        await user.click(screen.getByRole('button', { name: /Novo Lead/i }));
        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByLabelText('Empresa *'), 'Nova Empresa');
        await user.type(within(dialog).getByLabelText('Nome do Contato *'), 'Bruno Novo');
        await user.type(within(dialog).getByLabelText('Email *'), 'bruno@example.invalid');
        await user.type(within(dialog).getByLabelText('Telefone'), '11977772222');
        await user.click(within(dialog).getByRole('button', { name: 'Cadastrar Lead' }));

        await waitFor(() => expect(mocks.createLead).toHaveBeenCalledWith({
            company: 'Nova Empresa',
            contact_name: 'Bruno Novo',
            email: 'bruno@example.invalid',
            phone: '11977772222',
            interest: '',
            status: 'Novo',
        }));

        // Appears in the list immediately with no extra full-page reload or refetch
        await screen.findByText('Bruno Novo');
        expect(screen.getAllByText('Nova Empresa').length).toBeGreaterThan(0);
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(mocks.getLeads).toHaveBeenCalledTimes(1);
        expect(mocks.toastSuccess).toHaveBeenCalledWith('Lead cadastrado com sucesso!');
    });

    it('edits a lead and updates the row immediately without reloading', async () => {
        const updatedLead: Lead = {
            ...existingLead,
            company: 'Empresa Atualizada',
            status: 'Qualificado',
        };
        mocks.updateLead.mockResolvedValue(updatedLead);

        const user = userEvent.setup();
        render(<LeadsClientPage />);
        await screen.findByText('Ana Inicial');

        await user.click(screen.getByRole('button', { name: 'Ações do lead Ana Inicial' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Editar lead Ana Inicial' }));

        const dialog = await screen.findByRole('dialog');
        const companyInput = within(dialog).getByLabelText('Empresa *');
        await user.clear(companyInput);
        await user.type(companyInput, 'Empresa Atualizada');
        await user.selectOptions(within(dialog).getByLabelText('Status'), 'Qualificado');
        await user.click(within(dialog).getByRole('button', { name: 'Salvar Alterações' }));

        await waitFor(() => expect(mocks.updateLead).toHaveBeenCalledWith(existingLead.id, {
            company: 'Empresa Atualizada',
            contact_name: existingLead.contact_name,
            email: existingLead.email,
            phone: existingLead.phone,
            interest: existingLead.interest,
            status: 'Qualificado',
        }));

        expect((await screen.findAllByText('Empresa Atualizada')).length).toBeGreaterThan(0);
        expect(screen.queryByText('Empresa Inicial')).toBeNull();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(mocks.toastSuccess).toHaveBeenCalledWith('Lead atualizado com sucesso!');
    });

    it('keeps the dialog open and shows an honest inline alert on server error without announcing success', async () => {
        mocks.createLead.mockRejectedValue(new Error('Dados inválidos. Confira os campos enviados.'));
        const user = userEvent.setup();
        render(<LeadsClientPage />);
        await screen.findByText('Ana Inicial');

        await user.click(screen.getByRole('button', { name: /Novo Lead/i }));
        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByLabelText('Empresa *'), 'Empresa Erro');
        await user.type(within(dialog).getByLabelText('Nome do Contato *'), 'Contato Erro');
        await user.type(within(dialog).getByLabelText('Email *'), 'erro@example.invalid');
        await user.click(within(dialog).getByRole('button', { name: 'Cadastrar Lead' }));

        expect(await within(dialog).findByRole('alert')).toHaveTextContent('Dados inválidos');
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(mocks.toastSuccess).not.toHaveBeenCalled();
    });

    it('disables edit/delete on Converted leads and removes an unlinked lead immediately on Admin delete', async () => {
        mocks.deleteLead.mockResolvedValue({ id: existingLead.id });
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        try {
            const user = userEvent.setup();
            render(<LeadsClientPage />);
            await screen.findByText('Carlos Convertido');

            // Converted lead actions are all disabled so its RowActionsMenu trigger is disabled
            expect(screen.getByRole('button', { name: 'Ações do lead Carlos Convertido' })).toBeDisabled();

            // Admin deletes unlinked lead and list updates immediately without reload
            await user.click(screen.getByRole('button', { name: 'Ações do lead Ana Inicial' }));
            await user.click(await screen.findByRole('menuitem', { name: 'Excluir lead Ana Inicial' }));

            await waitFor(() => expect(mocks.deleteLead).toHaveBeenCalledWith(existingLead.id));
            await waitFor(() => expect(screen.queryByText('Ana Inicial')).toBeNull());
            expect(screen.getByText('Carlos Convertido')).toBeInTheDocument();
        } finally {
            confirmSpy.mockRestore();
        }
    });

    it('blocks roles without leads:read without fetching leads, and shows an honest error when fetch fails', async () => {
        mocks.permissions = new Set();
        const { unmount } = render(<LeadsClientPage />);
        expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão');
        expect(mocks.getLeads).not.toHaveBeenCalled();
        unmount();

        mocks.permissions = new Set(['leads:read']);
        mocks.getLeads.mockRejectedValueOnce(new Error('Falha ao consultar o servidor.'));
        render(<LeadsClientPage />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao consultar o servidor.');
        expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
    });

    it('exposes only the four canonical lead statuses in the status filter', async () => {
        render(<LeadsClientPage />);
        await screen.findByText('Ana Inicial');
        const filter = screen.getByLabelText('Filtrar leads por status');
        expect(within(filter).getAllByRole('option').map((opt) => opt.getAttribute('value'))).toEqual([
            'all', 'Novo', 'Qualificado', 'Convertido', 'Perdido',
        ]);
    });

    it('retries conversion with the same key and refreshes after confirmation', async () => {
        const lead = {
            ...existingLead, cnpj: '04.252.011/0001-10', zip: '80010-000',
            city: 'Curitiba', street: 'Rua Sintética', number: '10', state: 'PR',
        };
        mocks.getLeads.mockResolvedValueOnce([lead]).mockResolvedValueOnce([{ ...lead, status: 'Convertido' }]);
        mocks.convertLead.mockRejectedValueOnce(new Error('Falha na conexão.')).mockResolvedValueOnce({});
        const user = userEvent.setup();
        render(<LeadsClientPage />);

        await user.click(await screen.findByRole('button', { name: 'Ações do lead Ana Inicial' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Converter lead Ana Inicial' }));
        const submit = await screen.findByRole('button', { name: 'Concluir Conversão' });
        expect(screen.getByLabelText('CNPJ *')).toHaveValue(lead.cnpj);
        await user.click(submit);
        expect(await screen.findByRole('alert')).toHaveTextContent('Falha na conexão.');
        expect(mocks.getLeads).toHaveBeenCalledTimes(1);
        await user.click(submit);

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(mocks.convertLead).toHaveBeenCalledTimes(2);
        expect(mocks.convertLead.mock.calls[1]).toEqual(mocks.convertLead.mock.calls[0]);
        expect(mocks.convertLead.mock.calls[0][1]).toEqual({
            cnpj: lead.cnpj, zip: lead.zip, city: lead.city, street: lead.street, number: lead.number,
            state: lead.state, ie: '', complement: '', neighborhood: '',
        });
        expect(mocks.getLeads).toHaveBeenCalledTimes(2);
    });

    it('hides forbidden seller actions and offers conversion for open leads', async () => {
        mocks.permissions = new Set(['leads:read', 'leads:create', 'leads:edit']);
        const user = userEvent.setup();
        render(<LeadsClientPage />);
        await screen.findByText('Ana Inicial');

        await user.click(screen.getByRole('button', { name: 'Ações do lead Ana Inicial' }));
        expect(await screen.findByRole('menuitem', { name: 'Editar lead Ana Inicial' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: 'Excluir lead Ana Inicial' })).toBeNull();
        expect(screen.getByRole('menuitem', { name: 'Converter lead Ana Inicial' })).not.toHaveAttribute('data-disabled');

        await user.keyboard('{Escape}');
        await user.click(screen.getByRole('button', { name: 'Visualização em cards' }));
        expect(screen.getByRole('button', { name: 'Converter' })).toBeEnabled();
        await user.click(screen.getByRole('button', { name: 'Ações do lead Ana Inicial' }));
        expect(await screen.findByRole('menuitem', { name: 'Editar' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: 'Excluir' })).toBeNull();
        expect(mocks.convertLead).not.toHaveBeenCalled();
    });
});
