import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '@crm/back/contracts/account';
import { CustomerFormModal } from '@/components/customers/CustomerFormModal';
import { LeadFormModal } from '@/components/leads/LeadFormModal';
import { ContactFormModal } from '@/components/contacts/ContactFormModal';
import { ProductFormModal } from '@/components/products/ProductFormModal';

const mocks = vi.hoisted(() => ({
    routerRefresh: vi.fn(),
    createAccount: vi.fn(),
    updateAccount: vi.fn(),
    getAccounts: vi.fn(),
    createContact: vi.fn(),
    updateContact: vi.fn(),
    createLead: vi.fn(),
    updateLead: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    toastError: vi.fn(),
    toastSuccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({
        push: vi.fn(),
        replace: vi.fn(),
        refresh: mocks.routerRefresh,
        back: vi.fn(),
        forward: vi.fn(),
        prefetch: vi.fn(),
    }),
}));

vi.mock('sonner', () => ({
    toast: {
        error: mocks.toastError,
        success: mocks.toastSuccess,
    },
}));

vi.mock('@/api-clients/customers', () => ({
    createAccount: mocks.createAccount,
    updateAccount: mocks.updateAccount,
    getAccounts: mocks.getAccounts,
}));

vi.mock('@/api-clients/contacts', () => ({
    createContact: mocks.createContact,
    updateContact: mocks.updateContact,
}));

vi.mock('@/api-clients/leads', () => ({
    createLead: mocks.createLead,
    updateLead: mocks.updateLead,
}));

vi.mock('@/api-clients/products', () => ({
    createProduct: mocks.createProduct,
    updateProduct: mocks.updateProduct,
}));

function makeSyntheticAccount(overrides: Partial<Account> = {}): Account {
    return {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        name: 'Empresa Sintética Ltda',
        cnpj: '12.345.678/0001-99',
        status: 'active',
        aggregate_revision: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        contacts: [],
        branches: [],
        tags: [],
        ...overrides,
    };
}

describe('CustomerFormModal revision and honest error behavior', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('keeps the modal open and displays a role="alert" error when updateAccount returns failure', async () => {
        mocks.updateAccount.mockResolvedValueOnce({
            success: false,
            error: 'Empresa alterada por outro usuário. Recarregue antes de salvar.',
        });
        const onOpenChange = vi.fn();
        const user = userEvent.setup();

        render(
            <CustomerFormModal
                open={true}
                onOpenChange={onOpenChange}
                customer={makeSyntheticAccount()}
            />,
        );

        await user.click(screen.getByRole('button', { name: /Salvar Alterações/i }));

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent(
                'Empresa alterada por outro usuário. Recarregue antes de salvar.',
            ),
        );
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(mocks.routerRefresh).not.toHaveBeenCalled();
    });

    it('blocks duplicate submission while save is in flight and closes only after confirmed success', async () => {
        let resolveSave: ((value: { success: boolean }) => void) | undefined;
        mocks.createAccount.mockImplementationOnce(
            () =>
                new Promise<{ success: boolean }>((resolve) => {
                    resolveSave = resolve;
                }),
        );
        const onOpenChange = vi.fn();
        const user = userEvent.setup();

        render(<CustomerFormModal open={true} onOpenChange={onOpenChange} />);

        await user.type(screen.getByLabelText('Razão Social / Nome'), 'Nova Conta Sintética');
        const submitButton = screen.getByRole('button', { name: /Cadastrar Empresa/i });

        await user.click(submitButton);
        expect(mocks.createAccount).toHaveBeenCalledTimes(1);
        expect(submitButton).toBeDisabled();

        await user.click(submitButton);
        expect(mocks.createAccount).toHaveBeenCalledTimes(1);
        expect(onOpenChange).not.toHaveBeenCalledWith(false);

        resolveSave?.({ success: true });

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(mocks.routerRefresh).toHaveBeenCalledTimes(1);
    });
});

describe('Create form modals accessible label bindings', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getAccounts.mockResolvedValue([]);
    });

    it('binds LeadFormModal fields to visible labels', () => {
        render(<LeadFormModal isOpen={true} onClose={vi.fn()} />);

        expect(screen.getByLabelText('Empresa *')).toBeInTheDocument();
        expect(screen.getByLabelText('Nome do Contato *')).toBeInTheDocument();
        expect(screen.getByLabelText('Email *')).toBeInTheDocument();
        expect(screen.getByLabelText('Telefone')).toBeInTheDocument();
        expect(screen.getByLabelText('Interesse Principal')).toBeInTheDocument();
    });

    it('binds ContactFormModal fields and company selector to accessible labels', async () => {
        render(<ContactFormModal isOpen={true} onClose={vi.fn()} />);

        await waitFor(() => expect(mocks.getAccounts).toHaveBeenCalledTimes(1));
        expect(screen.getByLabelText('Empresa')).toBeInTheDocument();
        expect(screen.getByLabelText('Nome Completo *')).toBeInTheDocument();
        expect(screen.getByLabelText('Cargo')).toBeInTheDocument();
        expect(screen.getByLabelText('Email *')).toBeInTheDocument();
        expect(screen.getByLabelText('LinkedIn')).toBeInTheDocument();
        expect(screen.getByLabelText('Celular')).toBeInTheDocument();
        expect(screen.getByLabelText('Telefone Fixo')).toBeInTheDocument();
    });

    it('binds CustomerFormModal core fields and tag action controls', () => {
        render(<CustomerFormModal open={true} onOpenChange={vi.fn()} />);

        expect(screen.getByLabelText('Razão Social / Nome')).toBeInTheDocument();
        expect(screen.getByLabelText('CNPJ')).toBeInTheDocument();
        expect(screen.getByLabelText('Inscrição Estadual')).toBeInTheDocument();
        expect(screen.getByLabelText('CEP')).toBeInTheDocument();
        expect(screen.getByLabelText('Logradouro')).toBeInTheDocument();
        expect(screen.getByLabelText('Cidade')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Adicionar tag' })).toBeInTheDocument();
    });

    it('binds ProductFormModal fields and exposes keyboard-operable icon selection', async () => {
        const user = userEvent.setup();
        render(
            <ProductFormModal
                open={true}
                onOpenChange={vi.fn()}
                existingBrands={['Marca QA']}
                existingCategories={['Hardware']}
            />,
        );

        expect(screen.getByLabelText('Nome do Produto')).toBeInTheDocument();
        expect(screen.getByLabelText('SKU / Part Number')).toBeInTheDocument();
        expect(screen.getByLabelText(/Descrição/i)).toBeInTheDocument();

        const serverButton = screen.getByRole('button', { name: 'Server' });
        const cloudButton = screen.getByRole('button', { name: 'Cloud' });
        expect(serverButton).toHaveAttribute('aria-pressed', 'true');
        expect(cloudButton).toHaveAttribute('aria-pressed', 'false');

        await user.click(cloudButton);
        expect(cloudButton).toHaveAttribute('aria-pressed', 'true');
        expect(serverButton).toHaveAttribute('aria-pressed', 'false');
    });
});
