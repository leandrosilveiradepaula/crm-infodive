import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { organizationSchema } from '@crm/back/contracts/organization';

const mocks = vi.hoisted(() => ({
    pathname: '/dashboard',
    routerRefresh: vi.fn(),
    routerPush: vi.fn(),
    signOut: vi.fn<() => Promise<void>>(),
    toggleTheme: vi.fn(),
    setTheme: vi.fn(),
    saveOrgSettings: vi.fn(),
    getOrganization: vi.fn(),
    requirePermission: vi.fn(),
    readOperationalReadiness: vi.fn(),
}));

vi.mock('next/navigation', () => ({
    usePathname: () => mocks.pathname,
    useRouter: () => ({
        refresh: mocks.routerRefresh,
        push: mocks.routerPush,
        replace: vi.fn(),
        back: vi.fn(),
        forward: vi.fn(),
        prefetch: vi.fn(),
    }),
}));

vi.mock('next-themes', () => ({
    useTheme: () => ({
        theme: 'light',
        setTheme: mocks.setTheme,
    }),
}));

vi.mock('@/components/providers/ThemeProvider', () => ({
    useTheme: () => ({
        theme: 'light',
        toggleTheme: mocks.toggleTheme,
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
        permissions: ['dashboard:read', 'deals:read', 'leads:read', 'clients:read', 'contacts:read', 'activities:read', 'orders:read', 'products:read', 'costs:read', 'mail:read', 'automations:manage', 'goals:read', 'settings:manage_organization', 'settings:manage_users', 'audit:view'],
        signOut: mocks.signOut,
    }),
}));

vi.mock('@/hooks/useDeals', () => ({
    useDeals: () => ({
        deals: [],
        updateDealStage: vi.fn(),
    }),
}));

vi.mock('@/api-clients/settings', () => ({
    saveOrgSettings: mocks.saveOrgSettings,
    getOrganization: mocks.getOrganization,
    getOrganizationLogo: vi.fn().mockResolvedValue(null),
    uploadOrganizationLogo: vi.fn(),
}));

vi.mock('@/components/settings/PipelineSettings', () => ({
    PipelineSettings: () => <div>PipelineSettingsMock</div>,
}));
vi.mock('@/components/settings/OrganizationThemeSettings', () => ({
    OrganizationThemeSettings: () => <div>OrganizationThemeSettingsMock</div>,
}));
vi.mock('@/components/settings/ProfileSettings', () => ({
    ProfileSettings: () => <div>ProfileSettingsMock</div>,
}));
vi.mock('@/components/settings/UsersSettings', () => ({
    UsersSettings: () => <div>UsersSettingsMock</div>,
}));
vi.mock('@/components/settings/AuditLogTab', () => ({
    AuditLogTab: () => <div>AuditLogTabMock</div>,
}));

vi.mock('@crm/back/lib/server-authorization', () => ({
    requirePermission: mocks.requirePermission,
}));

vi.mock('@crm/back/lib/operational-readiness', () => ({
    readOperationalReadiness: mocks.readOperationalReadiness,
}));

vi.mock('@/lib/next-request-adapter', () => ({
    runWithNextContext: <T,>(fn: () => Promise<T>) => fn(),
}));

vi.mock('sonner', () => ({
    toast: {
        success: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
    },
}));

import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { SettingsClientPage } from '@/app/(dashboard)/settings/client-page';
import { NewAutomationModal } from '@/components/automations/NewAutomationModal';
import * as priceListApiClient from '@/api-clients/price-lists';
import * as priceListBackApi from '@crm/back/api/price-lists';
import { GET as getHealthRoute } from '@/app/api/health/route';

const LIVE_MENU_ROUTES = new Set([
    '/dashboard',
    '/pipeline',
    '/leads',
    '/customers',
    '/contacts',
    '/activities',
    '/sales',
    '/products',
    '/price-lists',
    '/inbox',
    '/automations',
    '/reports',
    '/goals',
    '/settings', '/audit',
]);

const REMOVED_ROUTES = ['/design-preview', '/debug', '/goals-commissions', '/sales-orders', '/proposals'];

function makeOrgSettings() {
    return organizationSchema.parse({
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Empresa Sintética',
        revision: 0, updated_at: '2026-12-01T12:00:00.000Z',
    });
}

describe('Story 2.4 — Facades, legacy redirects, and dead code removed', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.pathname = '/dashboard';
        mocks.getOrganization.mockResolvedValue(makeOrgSettings());
    });

    it('renders Sidebar across all areas with only live routes and no removed redirect or facade links', () => {
        const areas = ['/dashboard', '/pipeline', '/activities', '/sales', '/inbox', '/reports', '/settings'];
        const seenHrefs = new Set<string>();

        for (const areaPath of areas) {
            mocks.pathname = areaPath;
            const { unmount } = render(
                <Sidebar
                    isMobileMenuOpen={true}
                    setIsMobileMenuOpen={vi.fn()}
                    isCollapsed={false}
                />,
            );

            const links = screen.getAllByRole('link');
            for (const link of links) {
                const href = link.getAttribute('href') ?? '';
                seenHrefs.add(href);
                expect(LIVE_MENU_ROUTES.has(href)).toBe(true);
                expect(REMOVED_ROUTES).not.toContain(href);
            }

            unmount();
        }

        expect(seenHrefs).toEqual(LIVE_MENU_ROUTES);
    });

    it('renders Header without the permanently disabled notification bell facade', () => {
        render(<Header onMenuClick={vi.fn()} />);

        expect(screen.queryByRole('button', { name: /Notificações indisponíveis/i })).toBeNull();
        expect(screen.getAllByRole('button', { name: /Buscar no CRM/i }).length).toBeGreaterThan(0);
        expect(screen.getByRole('button', { name: /Alternar tema/i })).toBeEnabled();
    });

    it('renders SettingsClientPage without Segurança tab and without no-op Alterar Logo button', async () => {
        const user = userEvent.setup();
        render(<SettingsClientPage />);

        for (const expectedTab of ['Organização', 'Perfil', 'Equipe', 'Auditoria']) {
            expect(screen.getByRole('tab', { name: new RegExp(expectedTab, 'i') })).toBeInTheDocument();
        }
        expect(screen.queryByRole('tab', { name: /Segurança/i })).toBeNull();

        expect(screen.queryByRole('tab', { name: /Funil|Identidade|Geral/i })).toBeNull();
        expect(await screen.findByLabelText('Razão social ou nome fantasia')).toHaveValue('Empresa Sintética');
        expect(screen.getByLabelText('Logo da Organização')).toHaveAttribute('type', 'file');
        expect(screen.queryByRole('button', { name: /Alterar Logo/i })).toBeNull();
        expect(screen.getAllByRole('button', { name: /Salvar Organização/i })).toHaveLength(1);
        await user.click(screen.getByRole('tab', { name: /Perfil/i }));
        expect(await screen.findByText('OrganizationThemeSettingsMock')).toBeInTheDocument();
    });

    it('offers only executable triggers and actions in NewAutomationModal', async () => {
        const user = userEvent.setup();
        render(<NewAutomationModal onClose={vi.fn()} onSave={vi.fn().mockResolvedValue(undefined)} />);

        await user.type(screen.getByLabelText('Nome da automação'), 'Follow-up comercial');
        await user.click(screen.getByRole('button', { name: /Próximo/i }));

        expect(screen.getByRole('button', { name: /Oportunidade Criada/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Oportunidade Movida/i })).toBeInTheDocument();

        for (const removedTrigger of [
            /Atividade criada/i,
            /Proposta enviada/i,
            /Campo atualizado/i,
            /Oportunidade estagnada/i,
            /Proposta não visualizada/i,
            /Oportunidade sem valor/i,
            /Oportunidade sem produtos/i,
            /Revisão diária/i,
        ]) {
            expect(screen.queryByText(removedTrigger)).toBeNull();
        }

        await user.click(screen.getByRole('button', { name: /Próximo/i }));

        expect(screen.getByRole('button', { name: /Criar Tarefa/i })).toBeInTheDocument();
        for (const removedAction of [
            /Enviar e-mail/i,
            /Enviar notificação/i,
            /Atualizar campo/i,
            /Criar atividade/i,
            /Mover oportunidade/i,
            /Atribuir responsável/i,
        ]) {
            expect(screen.queryByRole('button', { name: removedAction })).toBeNull();
        }
    });

    it('removes legacy price-list actions from both client and back API and returns 404 on RPC dispatch', async () => {
        const legacyActions = [
            'importPriceListAction',
            'saveTemplateAction',
            'getTemplateAction',
            'deletePriceListAction',
        ];
        const activeActions = [
            'getPriceLists',
            'getPriceListItems',
            'getSupplierCostReferences',
            'previewPriceListAction',
            'confirmPriceListAction',
        ];

        for (const action of activeActions) {
            expect(typeof (priceListApiClient as Record<string, unknown>)[action]).toBe('function');
            expect(typeof (priceListBackApi as Record<string, unknown>)[action]).toBe('function');
        }

        for (const action of legacyActions) {
            expect(action in priceListApiClient).toBe(false);
            expect(action in priceListBackApi).toBe(false);

            const response = await priceListBackApi.handlePriceListsApi(
                new Request('http://localhost/api/crm/price-lists', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ op: action, args: [] }),
                }),
            );
            expect(response.status).toBe(404);
            expect(await response.json()).toMatchObject({
                ok: false,
                error: { code: 'CRM_NOT_FOUND' },
            });
        }
    });

    it('cannot dynamically import removed facade pages, redirects, or dead components', async () => {
        const removedSpecifiers = [
            '../src/app/(dashboard)/design-preview/page',
            '../src/app/debug/page',
            '../src/app/(dashboard)/goals-commissions/page',
            '../src/app/(dashboard)/sales-orders/page',
            '../src/app/(dashboard)/proposals/page',
            '../src/components/pipeline/ai/RiskRadar',
            '../src/components/settings/SecurityTab',
            '../src/components/proposals/ProposalTemplateSelector',
            '../src/components/proposals/TemplateCard',
            '../src/hooks/useProposalIntelligence',
        ];

        for (const specifier of removedSpecifiers) {
            await expect(import(/* @vite-ignore */ specifier)).rejects.toThrow();
        }
    });

    it('keeps /api/health responding with 403 for unauthorized, 200 when ready, and 503 when degraded', async () => {
        mocks.requirePermission.mockRejectedValueOnce(new Error('Forbidden'));
        const denied = await getHealthRoute();
        expect(denied.status).toBe(403);
        expect(denied.headers.get('cache-control')).toBe('private, no-store');
        expect(await denied.json()).toEqual({ error: 'Acesso negado.' });

        const adminContext = { userId: 'user-1', organizationId: 'org-1', role: 'admin' };
        mocks.requirePermission.mockResolvedValueOnce(adminContext);
        mocks.readOperationalReadiness.mockResolvedValueOnce({
            status: 'ready',
            checks: { database: 'ok' },
        });
        const ready = await getHealthRoute();
        expect(ready.status).toBe(200);
        expect(ready.headers.get('cache-control')).toBe('private, no-store');
        expect(await ready.json()).toEqual({ status: 'ready', checks: { database: 'ok' } });
        expect(mocks.readOperationalReadiness).toHaveBeenCalledWith(adminContext);

        mocks.requirePermission.mockResolvedValueOnce(adminContext);
        mocks.readOperationalReadiness.mockResolvedValueOnce({
            status: 'degraded',
            checks: { database: 'error' },
        });
        const degraded = await getHealthRoute();
        expect(degraded.status).toBe(503);
        expect(await degraded.json()).toEqual({ status: 'degraded', checks: { database: 'error' } });
    });
});
