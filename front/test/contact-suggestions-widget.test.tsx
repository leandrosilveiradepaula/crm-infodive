import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@crm/back/contracts/auth';
import { ContactSuggestionsWidget } from '@/components/email/ContactSuggestionsWidget';

const mocks = vi.hoisted(() => ({
    permissions: [] as Permission[], getAccounts: vi.fn(), getContactSuggestions: vi.fn(),
    approveContactSuggestion: vi.fn(), rejectContactSuggestion: vi.fn(), ignoreContactSender: vi.fn(),
}));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (permission: Permission) => mocks.permissions.includes(permission) }) }));
vi.mock('@/api-clients/mail', () => mocks);
vi.mock('@/api-clients/customers', () => ({ getAccounts: mocks.getAccounts }));
vi.mock('@/api-clients/customers', () => mocks);

const suggestion = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'Remetente Sintético',
    email: 'remetente@example.invalid', created_at: '2026-12-10T00:00:00.000Z' };
const account = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Conta Sintética' };

describe('sugestões de contato', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.permissions = ['contacts:create'];
        mocks.getContactSuggestions.mockResolvedValue([suggestion]);
        mocks.getAccounts.mockResolvedValue([account]);
    });
    afterEach(cleanup);

    it('aprova na Conta escolhida e tira a sugestão da lista', async () => {
        const user = userEvent.setup();
        render(<ContactSuggestionsWidget showEmptyState />);

        await user.click(await screen.findByRole('button', { name: 'Aprovar sugestão de Remetente Sintético' }));
        const confirm = await screen.findByRole('button', { name: 'Criar contato' });
        expect(confirm).toBeDisabled();
        await user.selectOptions(screen.getByRole('combobox', { name: 'Conta do contato Remetente Sintético' }), account.id);
        await user.click(confirm);

        expect(mocks.approveContactSuggestion).toHaveBeenCalledWith({ id: suggestion.id, account_id: account.id });
        expect(await screen.findByText('Nenhuma sugestão de contato pendente.')).toBeVisible();
    });

    it.each([
        ['Rejeitar sugestão de Remetente Sintético', 'rejectContactSuggestion'],
        ['Ignorar para sempre Remetente Sintético', 'ignoreContactSender'],
    ] as const)('%s remove a sugestão depois da confirmação', async (label, operation) => {
        const user = userEvent.setup();
        render(<ContactSuggestionsWidget showEmptyState />);

        await user.click(await screen.findByRole('button', { name: label }));

        expect(mocks[operation]).toHaveBeenCalledWith(suggestion.id);
        expect(await screen.findByText('Nenhuma sugestão de contato pendente.')).toBeVisible();
    });

    it('mostra o erro do servidor e mantém a sugestão', async () => {
        mocks.rejectContactSuggestion.mockRejectedValue(new Error('Esta sugestão já foi decidida. Atualize a lista.'));
        const user = userEvent.setup();
        render(<ContactSuggestionsWidget />);

        await user.click(await screen.findByRole('button', { name: /Rejeitar sugestão/ }));

        expect(await screen.findByRole('alert')).toHaveTextContent('já foi decidida');
        expect(screen.getByText(suggestion.name)).toBeVisible();
    });

    it('não oferece aprovação a quem não cria Contato', async () => {
        mocks.permissions = [];
        render(<ContactSuggestionsWidget />);

        expect(await screen.findByRole('button', { name: /Rejeitar sugestão/ })).toBeEnabled();
        expect(screen.queryByRole('button', { name: /Aprovar sugestão/ })).not.toBeInTheDocument();
    });
});
