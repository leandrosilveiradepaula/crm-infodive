import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@crm/back/contracts/auth';
import { AccountContactsTab } from '@/components/customers/AccountContactsTab';
import { ContactSuggestionsWidget } from '@/components/email/ContactSuggestionsWidget';

const mocks = vi.hoisted(() => ({
    permissions: [] as Permission[], getContacts: vi.fn(), createContact: vi.fn(), updateContact: vi.fn(), deleteContact: vi.fn(),
    getContactSuggestions: vi.fn(), rejectContactSuggestion: vi.fn(), ignoreContactForever: vi.fn(),
}));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (permission: Permission) => mocks.permissions.includes(permission) }) }));
vi.mock('@/api-clients/contacts', () => mocks);
const account = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Conta Sintética' };
const contact = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', organization_id: account.id, account_id: account.id,
    name: 'Contato Sintético', email: '', mobile_phone: '', landline_phone: '', role: '', linkedin: '', is_primary: false, revision: 0,
    created_at: '2026-12-10T00:00:00.000Z', updated_at: '2026-12-10T00:00:00.000Z' };

describe('contacts only inside account', () => {
    beforeEach(() => { vi.clearAllMocks(); mocks.permissions = ['contacts:read', 'contacts:create', 'contacts:edit', 'contacts:delete']; mocks.getContacts.mockResolvedValue([]); });
    afterEach(cleanup);
    it('creates within the fixed account and updates the list after confirmed save', async () => {
        const user = userEvent.setup();
        mocks.createContact.mockResolvedValueOnce(contact);
        render(<AccountContactsTab account={account} />);
        await screen.findByText('Nenhum contato encontrado.');
        await user.click(screen.getByRole('button', { name: 'Novo Contato' }));
        expect(screen.getByText('Conta: Conta Sintética')).toBeVisible();
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        await user.type(screen.getByLabelText('Nome Completo *'), contact.name);
        mocks.getContacts.mockResolvedValueOnce([contact]);
        await user.click(screen.getByRole('button', { name: 'Cadastrar Contato' }));
        await screen.findByText(contact.name);
        expect(mocks.createContact).toHaveBeenCalledWith(expect.objectContaining({ account_id: account.id, name: contact.name }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    it('shows a real load error and hides mutation actions for Operations', async () => {
        mocks.permissions = ['contacts:read'];
        mocks.getContacts.mockRejectedValueOnce(new Error('Falha de consulta'));
        render(<AccountContactsTab account={account} />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Falha de consulta');
        expect(screen.queryByRole('button', { name: 'Novo Contato' })).not.toBeInTheDocument();
        expect(screen.queryByText('Nenhum contato encontrado.')).not.toBeInTheDocument();
        const user = userEvent.setup();
        mocks.getContacts.mockResolvedValueOnce([contact]);
        await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
        await screen.findByText(contact.name);
        expect(screen.queryByRole('button', { name: /Ações do contato/ })).not.toBeInTheDocument();
    });
    it('keeps the editor open on conflict and sends the contact revision', async () => {
        const user = userEvent.setup();
        mocks.getContacts.mockResolvedValueOnce([contact]);
        mocks.updateContact.mockRejectedValueOnce(new Error('Os dados foram alterados. Atualize e tente novamente.'));
        render(<AccountContactsTab account={account} />);
        await screen.findByText(contact.name);
        await user.click(screen.getByRole('button', { name: 'Ações do contato Contato Sintético' }));
        await user.click(screen.getByRole('menuitem', { name: 'Editar contato Contato Sintético' }));
        await user.click(await screen.findByRole('button', { name: 'Salvar Alterações' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Os dados foram alterados');
        expect(screen.getByRole('dialog')).toBeVisible();
        expect(mocks.updateContact).toHaveBeenCalledWith(expect.objectContaining({ id: contact.id, account_id: account.id, revision: 0 }));
    });
});

describe('suggestion transition until 10.6', () => {
    afterEach(cleanup);
    it('keeps approval disabled and shows a rejection error without removing the suggestion', async () => {
        vi.clearAllMocks();
        mocks.getContactSuggestions.mockResolvedValueOnce([{ id: contact.id, name: contact.name, email: 'synthetic@example.invalid' }]);
        mocks.rejectContactSuggestion.mockRejectedValueOnce(new Error('Falha'));
        render(<ContactSuggestionsWidget />);
        const approval = await screen.findByRole('button', { name: /Aprovar sugestão.*indisponível/ });
        expect(approval).toBeDisabled();
        expect(screen.getByText(/A aprovação de sugestões volta em breve/)).toBeVisible();
        const user = userEvent.setup();
        await user.click(approval);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Rejeitar' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar');
        expect(screen.getByText(contact.name)).toBeVisible();
        await waitFor(() => expect(screen.getByRole('button', { name: 'Rejeitar' })).toBeEnabled());
    });
});
