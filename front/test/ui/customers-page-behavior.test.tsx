import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@crm/back/contracts/auth';
import type { Account } from '@crm/back/contracts/account';
import { RpcClientError } from '@/api-clients/rpc-client';

const mocks = vi.hoisted(() => ({
    permissions: [] as Permission[],
    getAccounts: vi.fn(),
    deleteAccount: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/hooks/usePermissions', () => ({
    usePermissions: () => ({ can: (permission: Permission) => mocks.permissions.includes(permission) }),
}));
vi.mock('@/api-clients/customers', () => ({
    getAccounts: mocks.getAccounts,
    deleteAccount: mocks.deleteAccount,
    createAccount: vi.fn(),
    updateAccount: vi.fn(),
    updateAccountBilling: vi.fn(),
    getAccountDocuments: vi.fn().mockResolvedValue([]),
    uploadAccountDocument: vi.fn(),
    getAccountDocumentSignedUrl: vi.fn(),
    deleteAccountDocument: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

import CustomersClientPage from '@/app/(dashboard)/customers/client-page';

const sampleAccount: Account = {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    revision: 0,
    name: 'Empresa Sintética SA',
    cnpj: '11.222.333/0001-81',
    ie: '123',
    segment: 'Tecnologia',
    relationship_type: 'Cliente',
    status: 'Ativo',
    zip: '01310-100',
    street: 'Av. Paulista',
    number: '100',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
    contacts: [],
    branches: [],
    tags: [],
};

describe('CustomersClientPage new-DB loading and role-gated actions (Story 5.1)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.permissions = [];
    });
    afterEach(() => cleanup());

    it('renders a real error alert instead of an empty list when getAccounts fails with CRM_UNAUTHENTICATED', async () => {
        mocks.permissions = ['clients:read', 'clients:create', 'clients:edit'];
        mocks.getAccounts.mockRejectedValueOnce(new RpcClientError('CRM_UNAUTHENTICATED'));

        render(<CustomersClientPage />);

        expect(await screen.findByRole('alert')).toHaveTextContent('Sessão inválida');
        expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled();
        expect(screen.queryByText('Nenhuma empresa encontrada')).not.toBeInTheDocument();
    });

    it('hides create and import actions for Operations while keeping accounts readable', async () => {
        mocks.permissions = ['clients:read', 'clients:view_all', 'clients:edit_billing'];
        mocks.getAccounts.mockResolvedValueOnce([sampleAccount]);

        render(<CustomersClientPage />);

        await waitFor(() => expect(screen.getByText('Empresa Sintética SA')).toBeInTheDocument());
        expect(screen.queryByRole('button', { name: /Novo Cadastro/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Importar Planilha/i })).not.toBeInTheDocument();
    });

    it('exposes create action for Seller and loads accounts from the new API', async () => {
        mocks.permissions = ['clients:read', 'clients:view_all', 'clients:create', 'clients:edit'];
        mocks.getAccounts.mockResolvedValueOnce([sampleAccount]);

        render(<CustomersClientPage />);

        await waitFor(() => expect(screen.getByText('Empresa Sintética SA')).toBeInTheDocument());
        expect(screen.getByRole('button', { name: /Novo Cadastro/i })).toBeEnabled();
    });

    it('keeps import disabled until the new database import is available', async () => {
        mocks.permissions = ['clients:read', 'clients:create', 'clients:edit'];
        mocks.getAccounts.mockResolvedValueOnce([sampleAccount]);
        const user = userEvent.setup();

        render(<CustomersClientPage />);

        const button = screen.getByRole('button', { name: 'Importar planilha indisponível; a importação volta em breve' });
        expect(button).toBeDisabled();
        expect(screen.getByText('A importação volta em breve.')).toBeVisible();
        await user.click(button);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mocks.toastSuccess).not.toHaveBeenCalled();
    });
});
