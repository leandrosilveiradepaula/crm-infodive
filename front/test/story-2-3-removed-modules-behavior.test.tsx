import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission, Role } from '@crm/back/contracts/auth';
import { permissionsForRole, roleAllowsPermission } from '../../back/src/domain/permission-matrix';
import * as drizzleSchema from '@crm/back/db/schema';
import type { Account } from '@crm/back/contracts/account';

const mocks = vi.hoisted(() => ({
    pathname: '/settings',
    routerRefresh: vi.fn(),
    signOut: vi.fn<() => Promise<void>>(),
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
        permissions: ['dashboard:read', 'deals:read', 'leads:read', 'clients:read', 'contacts:read', 'activities:read', 'orders:read', 'products:read', 'costs:read', 'mail:read', 'goals:read', 'settings:manage_organization'],
        signOut: mocks.signOut,
    }),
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
            '../src/app/(dashboard)/automations/page',
            '../src/app/api/crm/automations/route',
            '../src/api-clients/automations',
            '@crm/back/api/automations',
            '@crm/back/services/AutomationService',
            '@crm/back/contracts/automation',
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
