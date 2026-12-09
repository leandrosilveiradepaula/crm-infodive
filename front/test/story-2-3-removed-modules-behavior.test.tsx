import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission, Role } from '@crm/back/contracts/auth';
import { permissionsForRole, roleAllowsPermission } from '../../back/src/domain/permission-matrix';
import * as drizzleSchema from '@crm/back/db/schema';
import type { Account } from '@crm/back/contracts/account';

const mocks = vi.hoisted(() => ({
    pathname: '/settings',
    routerRefresh: vi.fn(),
    signOut: vi.fn<() => Promise<void>>(),
    createAutomation: vi.fn(),
    updateAutomation: vi.fn(),
    toggleAutomation: vi.fn(),
    deleteAutomation: vi.fn(),
    getAutomationHistory: vi.fn(),
    getAccountDocuments: vi.fn(),
    uploadAccountDocument: vi.fn(),
    getAccountDocumentSignedUrl: vi.fn(),
    deleteAccountDocument: vi.fn(),
}));

vi.mock('next/navigation', () => ({
    usePathname: () => mocks.pathname,
    useRouter: () => ({
        refresh: mocks.routerRefresh,
        push: vi.fn(),
        replace: vi.fn(),
        back: vi.fn(),
        forward: vi.fn(),
        prefetch: vi.fn(),
    }),
}));

vi.mock('@/hooks/useAuth', () => ({
    useAuth: () => ({
        profile: {
            id: 'user-1',
            full_name: 'Ana Admin',
            role: 'admin',
            avatar_url: '',
            organization_id: 'org-1',
        },
        permissions: ['dashboard:read', 'deals:read', 'leads:read', 'clients:read', 'contacts:read', 'activities:read', 'orders:read', 'products:read', 'costs:read', 'mail:read', 'automations:manage', 'goals:read', 'settings:manage_organization'],
        signOut: mocks.signOut,
    }),
}));

vi.mock('@/api-clients/automations', () => ({
    createAutomation: mocks.createAutomation,
    updateAutomation: mocks.updateAutomation,
    toggleAutomation: mocks.toggleAutomation,
    deleteAutomation: mocks.deleteAutomation,
    getAutomationHistory: mocks.getAutomationHistory,
}));

vi.mock('@/api-clients/customers', () => ({
    getAccountDocuments: mocks.getAccountDocuments,
    uploadAccountDocument: mocks.uploadAccountDocument,
    getAccountDocumentSignedUrl: mocks.getAccountDocumentSignedUrl,
    deleteAccountDocument: mocks.deleteAccountDocument,
}));

vi.mock('sonner', () => ({
    toast: {
        success: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
    },
}));

import { Sidebar } from '@/components/layout/Sidebar';
import { ViewAccountModal } from '@/components/customers/ViewAccountModal';
import AutomationsClientPage from '@/app/(dashboard)/automations/client-page';
import { NewAutomationModal } from '@/components/automations/NewAutomationModal';

function makeAccount(overrides: Partial<Account> = {}): Account {
    return {
        id: 'acc-1',
        name: 'Empresa Sintética SA',
        cnpj: '12.345.678/0001-90',
        segment: 'Tecnologia',
        status: 'Ativo',
        relationship_type: 'Cliente',
        contacts: [],
        branches: [],
        ...overrides,
    } as Account;
}

describe('Story 2.3 — Integrations, legal contracts, scheduled automations, and post-sales removed', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.pathname = '/settings';
        mocks.getAccountDocuments.mockResolvedValue([]);
    });

    it('renders Sidebar without Contratos or Integrações links across Relacionamento and Administração areas', () => {
        for (const path of ['/activities', '/settings', '/dashboard']) {
            mocks.pathname = path;
            const { unmount } = render(
                <Sidebar
                    isMobileMenuOpen={true}
                    setIsMobileMenuOpen={vi.fn()}
                    isCollapsed={false}
                />,
            );

            const links = screen.getAllByRole('link');
            const hrefs = links.map((link) => link.getAttribute('href') ?? '');
            const labels = links.map((link) => (link.textContent || link.getAttribute('aria-label') || '').trim());

            expect(hrefs.some((href) => href.startsWith('/contracts'))).toBe(false);
            expect(hrefs.some((href) => href.startsWith('/integrations'))).toBe(false);
            for (const label of labels) {
                expect(label).not.toMatch(/contratos|integraç/i);
            }

            expect(screen.queryByText(/Contratos/i)).toBeNull();
            expect(screen.queryByText(/Integrações/i)).toBeNull();
            unmount();
        }
    });

    it('renders ViewAccountModal without Pós-Venda tab while keeping core Account tabs', () => {
        render(
            <ViewAccountModal
                open={true}
                onOpenChange={vi.fn()}
                account={makeAccount()}
            />,
        );

        expect(screen.getByRole('tab', { name: /Visão Geral/i })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /Contatos/i })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /Filiais/i })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /Documentos/i })).toBeInTheDocument();
        expect(screen.queryByRole('tab', { name: /Pós-Venda/i })).toBeNull();
        expect(screen.queryByText(/Pós-Venda/i)).toBeNull();
    });

    it('removes time-based automations from UI and keeps FR-37 opportunity event task automation working', async () => {
        const user = userEvent.setup();
        const savedAutomation = {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Criar tarefa ao mudar etapa',
            description: 'Follow-up automático',
            category: 'followup' as const,
            enabled: false,
            runtimeState: 'ready' as const,
            revision: 'a'.repeat(64),
            trigger: { type: 'deal_moved' as const, config: {} },
            conditions: [],
            actions: [{ type: 'create_task' as const, config: { title: 'Enviar proposta atualizada', priority: 'high' as const, dueDays: 2 } }],
            createdBy: 'user-1',
            createdAt: '2026-12-09T10:00:00Z',
            updatedAt: '2026-12-09T10:00:00Z',
            executionCount: 0,
            successCount: 0,
            failureCount: 0,
            skippedCount: 0,
        };
        mocks.createAutomation.mockResolvedValueOnce({ success: true, data: savedAutomation });

        render(<AutomationsClientPage initialAutomations={[]} canManage={true} />);

        expect(screen.queryByText(/revisão diária/i)).toBeNull();
        expect(screen.queryByText(/executor externo/i)).toBeNull();

        await user.click(screen.getByRole('button', { name: /Criar Fluxo/i }));

        await user.type(screen.getByLabelText('Nome da automação'), 'Criar tarefa ao mudar etapa');
        await user.click(screen.getByRole('button', { name: /Próximo/i }));

        expect(screen.queryByText(/Revisão diária/i)).toBeNull();
        expect(screen.queryByLabelText(/Horário diário/i)).toBeNull();

        expect(screen.getByRole('button', { name: /Oportunidade Criada/i })).toBeInTheDocument();
        const dealMovedButton = screen.getByRole('button', { name: /Oportunidade Movida/i });
        await user.click(dealMovedButton);
        await user.click(screen.getByRole('button', { name: /Próximo/i }));

        await user.type(screen.getByLabelText('Assunto ou título da ação 1'), 'Enviar proposta atualizada');
        await user.click(screen.getByRole('button', { name: /Salvar fluxo/i }));

        await waitFor(() => expect(mocks.createAutomation).toHaveBeenCalledTimes(1));
        expect(mocks.createAutomation).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'Criar tarefa ao mudar etapa',
                enabled: false,
                trigger: { type: 'deal_moved', config: {} },
                actions: [
                    expect.objectContaining({
                        type: 'create_task',
                        config: expect.objectContaining({ title: 'Enviar proposta atualizada' }),
                    }),
                ],
            }),
        );
        expect(await screen.findByText('Criar tarefa ao mudar etapa')).toBeInTheDocument();
    });

    it('keeps FR-37 deal_created task automation selectable and submittable in NewAutomationModal', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn().mockResolvedValueOnce(undefined);

        render(<NewAutomationModal onClose={vi.fn()} onSave={onSave} />);

        await user.type(screen.getByLabelText('Nome da automação'), 'Primeiro contato automático');
        await user.click(screen.getByRole('button', { name: /Próximo/i }));
        await user.click(screen.getByRole('button', { name: /Oportunidade Criada/i }));
        await user.click(screen.getByRole('button', { name: /Próximo/i }));
        await user.type(screen.getByLabelText('Assunto ou título da ação 1'), 'Contatar cliente');
        await user.click(screen.getByRole('button', { name: /Salvar fluxo/i }));

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'Primeiro contato automático',
                enabled: false,
                trigger: { type: 'deal_created', config: {} },
                actions: [
                    expect.objectContaining({
                        type: 'create_task',
                        config: expect.objectContaining({ title: 'Contatar cliente' }),
                    }),
                ],
            }),
        );
    });

    it('cannot dynamically import removed integrations, legal contracts, post-sales, or scheduled automation modules', async () => {
        const removedSpecifiers = [
            '../src/app/api/crm/integrations/route',
            '../src/app/api/crm/contracts/route',
            '../src/app/api/contracts/[id]/pdf/route',
            '../src/app/(dashboard)/integrations/page',
            '../src/app/(dashboard)/contracts/page',
            '../src/api-clients/integrations',
            '../src/api-clients/contracts',
            '../src/components/integrations/IntegrationKeys',
            '../src/components/integrations/IntegrationWebhooks',
            '../src/components/contracts/ContractBuilder',
            '../src/components/contracts/ContractViewer',
            '../src/components/contracts/SignatureModal',
            '../src/components/customers/PostSalesTab',
            '../src/components/customers/ServiceContractModal',
            '../src/components/customers/CustomerAssetModal',
            '../src/hooks/useApiKeys',
            '../src/hooks/useWebhooks',
            '../src/types/integration',
            '../src/types/contract',
            '../src/types/postSales',
            '@crm/back/api/integrations',
            '@crm/back/api/contracts',
            '@crm/back/services/IntegrationService',
            '@crm/back/services/ContractService',
            '@crm/back/services/ServiceContractService',
            '@crm/back/services/AssetService',
            '@crm/back/lib/integration-registration',
            '@crm/back/pdf/ContractPdfDocument',
            '@crm/back/contracts/integration',
            '@crm/back/contracts/contract',
            '@crm/back/contracts/postSales',
            '../../back/scripts/lib/scheduled-automations.mjs',
        ];

        for (const specifier of removedSpecifiers) {
            await expect(import(/* @vite-ignore */ specifier)).rejects.toThrow();
        }
    });

    it('removes orphan integrations:manage permission from all roles in the permission matrix', () => {
        const roles: Role[] = ['admin', 'vendedor', 'operacoes'];
        const removedPermission = 'integrations:manage' as unknown as Permission;

        for (const role of roles) {
            const granted = permissionsForRole(role) as readonly string[];
            expect(granted).not.toContain('integrations:manage');
            expect(roleAllowsPermission(role, removedPermission)).toBe(false);
        }
    });

    it('does not include integrations, legal contracts, or post-sales tables in the Drizzle schema', () => {
        const schemaKeys = Object.keys(drizzleSchema);
        expect(schemaKeys).toContain('organizations');
        expect(
            schemaKeys.some((key) =>
                /integration|api.?key|webhook|^contracts$|service.?contract|customer.?asset/i.test(key),
            ),
        ).toBe(false);
    });
});
