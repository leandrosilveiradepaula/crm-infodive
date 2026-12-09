import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamMember } from '@crm/back/contracts/team';
import { UsersSettings } from '@/components/settings/UsersSettings';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), archive: vi.fn(), success: vi.fn(), allowed: true }));
vi.mock('@/api-clients/team', () => ({ getTeamMembers: mocks.list, createTeamMember: mocks.create, updateTeamMember: mocks.update, archiveTeamMember: mocks.archive }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => mocks.allowed }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ profile: { id: 'admin' } }) }));
vi.mock('sonner', () => ({ toast: { success: mocks.success } }));

const admin: TeamMember = { id: 'admin', name: 'Admin sintético', email: 'admin@example.invalid', role: 'admin', status: 'active', lastLoginAt: '2026-12-09T12:00:00Z', canReceivePortfolio: true };
const seller: TeamMember = { id: 'seller', name: 'Pessoa vendedora', email: 'seller@example.invalid', role: 'vendedor', status: 'active', lastLoginAt: null, canReceivePortfolio: true };
const operations: TeamMember = { ...seller, id: 'operations', name: 'Pessoa de operações', role: 'operacoes', canReceivePortfolio: false };
const archived: TeamMember = { ...seller, id: 'archived', name: 'Pessoa arquivada', status: 'archived', canReceivePortfolio: false };
const members = [admin, seller, operations, archived];

describe('team administration UI', () => {
    beforeEach(() => {
        vi.clearAllMocks(); mocks.allowed = true;
        mocks.list.mockResolvedValue(members);
    });

    it('lists actual last login or Nunca entrou and creates a member without password or invitation', async () => {
        const created = { ...seller, id: 'new', name: 'Nova pessoa', email: 'new@example.invalid', role: 'operacoes' as const };
        mocks.create.mockResolvedValue(created);
        mocks.list.mockResolvedValueOnce(members).mockResolvedValueOnce([...members, created]);
        const user = userEvent.setup(); render(<UsersSettings />);
        await screen.findByText(admin.name);
        expect(screen.getByText(/09\/12\/2026/)).toBeInTheDocument();
        expect(screen.getAllByText('Nunca entrou')).toHaveLength(3);
        await user.click(screen.getByRole('button', { name: 'Cadastrar usuário' }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).queryByLabelText(/senha/i)).toBeNull();
        await user.type(within(dialog).getByLabelText('Nome completo'), created.name);
        await user.type(within(dialog).getByLabelText('E-mail Microsoft'), created.email);
        const role = within(dialog).getByLabelText('Papel');
        expect(within(role).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual(['admin', 'vendedor', 'operacoes']);
        await user.selectOptions(role, 'operacoes');
        await user.click(within(dialog).getByRole('button', { name: 'Cadastrar usuário' }));
        await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ name: created.name, email: created.email, role: 'operacoes' }));
        await screen.findByText(created.name);
        expect(screen.queryByRole('dialog')).toBeNull();
        await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar equipe' })).toHaveFocus());
    });

    it('keeps the form open and shows a real server failure without announcing success', async () => {
        mocks.create.mockRejectedValue(new Error('Já existe um usuário cadastrado com esse e-mail.'));
        const user = userEvent.setup(); render(<UsersSettings />); await screen.findByText(admin.name);
        await user.click(screen.getByRole('button', { name: 'Cadastrar usuário' }));
        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByLabelText('Nome completo'), 'Nome sintético');
        await user.type(within(dialog).getByLabelText('E-mail Microsoft'), 'duplicate@example.invalid');
        await user.click(within(dialog).getByRole('button', { name: 'Cadastrar usuário' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Já existe um usuário');
        expect(screen.getByRole('dialog')).toBeInTheDocument(); expect(mocks.success).not.toHaveBeenCalled();
        expect(mocks.list).toHaveBeenCalledTimes(1);
    });

    it('edits one role with the existing email and preserves the dialog on last-admin validation', async () => {
        mocks.update.mockRejectedValue(new Error('A organização precisa manter pelo menos um Admin ativo.'));
        const user = userEvent.setup(); render(<UsersSettings />); await screen.findByText(admin.name);
        await user.click(screen.getByRole('button', { name: `Ações do usuário ${admin.name}` }));
        await user.click(await screen.findByRole('menuitem', { name: 'Editar usuário' }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByLabelText('E-mail Microsoft')).toHaveValue(admin.email);
        await user.selectOptions(within(dialog).getByLabelText('Papel'), 'vendedor');
        await user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('pelo menos um Admin ativo');
        expect(mocks.update).toHaveBeenCalledWith({ id: admin.id, name: admin.name, email: admin.email, role: 'vendedor' });
        expect(mocks.success).not.toHaveBeenCalled();
    });

    it('requires an eligible heir, never offers Operations/archived members, and confirms archive before refreshing', async () => {
        mocks.archive.mockResolvedValue({ member: { ...seller, status: 'archived' } });
        mocks.list.mockResolvedValueOnce(members).mockResolvedValueOnce(members.map((row) => row.id === seller.id ? { ...row, status: 'archived', canReceivePortfolio: false } : row));
        const user = userEvent.setup(); render(<UsersSettings />); await screen.findByText(seller.name);
        await user.click(screen.getByRole('button', { name: `Ações do usuário ${seller.name}` }));
        await user.click(await screen.findByRole('menuitem', { name: 'Arquivar usuário' }));
        const dialog = await screen.findByRole('dialog');
        const heirs = within(dialog).getByLabelText('Herdeiro da carteira');
        expect(within(heirs).queryByRole('option', { name: operations.name })).toBeNull();
        expect(within(heirs).queryByRole('option', { name: archived.name })).toBeNull();
        expect(within(heirs).queryByRole('option', { name: seller.name })).toBeNull();
        expect(within(dialog).getByRole('button', { name: 'Confirmar arquivamento' })).toBeDisabled();
        await user.selectOptions(heirs, admin.id);
        await user.click(within(dialog).getByRole('button', { name: 'Confirmar arquivamento' }));
        await waitFor(() => expect(mocks.archive).toHaveBeenCalledWith({ id: seller.id, heirId: admin.id }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(mocks.list).toHaveBeenCalledTimes(2);
        expect(screen.getByRole('button', { name: `Ações do usuário ${seller.name}` })).toBeDisabled();
    });

    it('does not request team data without the manage-users session capability', () => {
        mocks.allowed = false; render(<UsersSettings />);
        expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão'); expect(mocks.list).not.toHaveBeenCalled();
    });
});
