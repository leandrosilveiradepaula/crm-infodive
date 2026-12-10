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
    updateAccountBilling: vi.fn(),
    getAccounts: vi.fn(),
    getAccountsForSelect: vi.fn(),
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
    updateAccountBilling: mocks.updateAccountBilling,
    getAccounts: mocks.getAccounts,
}));

vi.mock('@/api-clients/contacts', () => ({
    getAccountsForSelect: mocks.getAccountsForSelect,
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
        organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        name: 'Empresa Sintética Ltda',
        cnpj: '11.222.333/0001-81',
        ie: '',
        segment: 'Geral',
        status: 'Ativo',
        zip: '',
        street: '',
        number: '',
        neighborhood: '',
        city: '',
        state: '',
        revision: 2,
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

    it('keeps the modal open and displays a role="alert" error when updateAccount fails with CRM_CONFLICT', async () => {
        mocks.updateAccount.mockRejectedValueOnce(
            new Error('Os dados foram alterados. Atualize e tente novamente.'),
        );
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
                'Os dados foram alterados. Atualize e tente novamente.',
            ),
        );
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(mocks.routerRefresh).not.toHaveBeenCalled();
    });

    it('blocks duplicate submission while save is in flight and closes only after confirmed success', async () => {
        let resolveSave: ((value: Account) => void) | undefined;
        mocks.createAccount.mockImplementationOnce(
            () =>
                new Promise<Account>((resolve) => {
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

        resolveSave?.(makeSyntheticAccount({ name: 'Nova Conta Sintética', revision: 0 }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(mocks.routerRefresh).toHaveBeenCalledTimes(1);
    });

    it('restricts billingOnly mode to billing fields and submits via updateAccountBilling with revision', async () => {
        const account = makeSyntheticAccount({
            payment_terms: '30 dias',
            branches: [{
                id: '11111111-1111-4111-8111-111111111111',
                name: 'Filial Sul',
                zip: '80010-000',
                street: 'Rua XV',
                number: '10',
                neighborhood: 'Centro',
                city: 'Curitiba',
                state: 'PR',
                cnpj: '11.444.777/0001-61',
                ie: '123',
                payment_terms: '30 dias',
            }],
        });
        mocks.updateAccountBilling.mockResolvedValueOnce({ ...account, payment_terms: '60 dias', revision: 3 });
        const onOpenChange = vi.fn();
        const user = userEvent.setup();

        render(
            <CustomerFormModal
                open={true}
                onOpenChange={onOpenChange}
                customer={account}
                billingOnly={true}
            />,
        );

        expect(screen.getByLabelText('Razão Social / Nome')).toBeDisabled();
        expect(screen.getByLabelText('Telefone')).toBeDisabled();
        expect(screen.getByLabelText('Nome da Filial')).toBeDisabled();
        expect(screen.queryByRole('button', { name: /Adicionar Filial/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Remover filial/i })).not.toBeInTheDocument();

        const terms = screen.getByLabelText(/Condições de Pagamento/i);
        await user.clear(terms);
        await user.type(terms, '60 dias');
        await user.click(screen.getByRole('button', { name: /Salvar Alterações/i }));

        await waitFor(() => expect(mocks.updateAccountBilling).toHaveBeenCalledOnce());
        expect(mocks.updateAccountBilling).toHaveBeenCalledWith(expect.objectContaining({
            id: account.id,
            revision: 2,
            payment_terms: '60 dias',
            branches: [expect.objectContaining({ id: '11111111-1111-4111-8111-111111111111' })],
        }));
        expect(mocks.updateAccount).not.toHaveBeenCalled();
    });
});

describe('Create form modals accessible label bindings', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getAccountsForSelect.mockResolvedValue([]);
    });

    it('binds LeadFormModal fields to visible labels', () => {
        render(<LeadFormModal isOpen={true} onClose={vi.fn()} />);

        expect(screen.getByLabelText('Empresa *')).toBeInTheDocument();
        expect(screen.getByLabelText('Nome do Contato *')).toBeInTheDocument();
        expect(screen.getByLabelText('Email *')).toBeInTheDocument();
        expect(screen.getByLabelText('Telefone')).toBeInTheDocument();
        expect(screen.getByLabelText('Interesse Principal')).toBeInTheDocument();
    });

    it('binds ContactFormModal fields within a fixed account', async () => {
        render(<ContactFormModal isOpen={true} onClose={vi.fn()} account={{ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Conta Sintética' }} />);

        expect(screen.getByText('Conta: Conta Sintética')).toBeInTheDocument();
        expect(mocks.getAccountsForSelect).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Nome Completo *')).toBeInTheDocument();
        expect(screen.getByLabelText('Cargo')).toBeInTheDocument();
        expect(screen.getByLabelText('Email')).toBeInTheDocument();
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
