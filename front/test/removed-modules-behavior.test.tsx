import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission, Role } from '@crm/back/contracts/auth';
import { permissionsForRole, roleAllowsPermission } from '../../back/src/domain/permission-matrix';
import * as drizzleSchema from '@crm/back/db/schema';
import type { Deal } from '@/types/deal';

const mocks = vi.hoisted(() => ({
    pathname: '/inbox',
    signOut: vi.fn<() => Promise<void>>(),
}));

vi.mock('next/navigation', () => ({
    usePathname: () => mocks.pathname,
}));

vi.mock('@/hooks/useAuth', () => ({
    useAuth: () => ({
        profile: {
            id: 'user-1',
            full_name: 'Ana Operações',
            role: 'admin',
            avatar_url: '',
            organization_id: 'org-1',
        },
        permissions: ['dashboard:read', 'deals:read', 'leads:read', 'clients:read', 'contacts:read', 'activities:read', 'orders:read', 'products:read', 'costs:read', 'mail:read', 'automations:manage', 'goals:read', 'settings:manage_organization'],
        signOut: mocks.signOut,
    }),
}));

import { Sidebar } from '@/components/layout/Sidebar';
import { OverviewTab } from '@/components/pipeline/tabs/OverviewTab';

function makeDeal(overrides: Partial<Deal> = {}): Deal {
    return {
        id: 'deal-1',
        title: 'Renovação Storage',
        company: 'Empresa Sintética Ltda',
        value: 50000,
        stage: 'proposal',
        probability: 60,
        owner: 'Ana Operações',
        deal_products: [
            {
                id: 'dp-1',
                deal_id: 'deal-1',
                product_id: 'prod-1',
                name: 'Storage Array',
                quantity: 1,
                unit_price: 50000,
                cost_price: 30000,
                margin_percent: 40,
            },
        ],
        ...overrides,
    };
}

describe('Story 2.2 — Service Desk, omnichannel, and gamification removed (behavioral verification)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.pathname = '/inbox';
    });

    it('renders Sidebar without Service Desk, gamification, or omnichannel links while keeping Outlook Inbox', () => {
        render(
            <Sidebar
                isMobileMenuOpen={true}
                setIsMobileMenuOpen={vi.fn()}
                isCollapsed={false}
            />,
        );

        const links = screen.getAllByRole('link');
        const hrefs = links.map((link) => link.getAttribute('href') ?? '');
        const labels = links.map((link) => (link.textContent || link.getAttribute('aria-label') || '').trim());

        expect(hrefs.some((href) => href.startsWith('/service-desk'))).toBe(false);
        expect(hrefs.some((href) => href.startsWith('/gamification'))).toBe(false);
        expect(hrefs.some((href) => href.startsWith('/omnichannel'))).toBe(false);

        for (const label of labels) {
            expect(label).not.toMatch(/service\s*desk|chamados|base de conhecimento|gamifica|ranking|omnichannel/i);
        }

        expect(screen.queryByText(/Service Desk/i)).toBeNull();
        expect(screen.queryByText(/Gamifica/i)).toBeNull();
        expect(screen.queryByText(/Omnichannel/i)).toBeNull();

        // Outlook email client (/inbox, FR-33) and Automations remain in Operação
        expect(screen.getByRole('link', { name: 'Inbox' })).toHaveAttribute('href', '/inbox');
        expect(screen.getByRole('link', { name: 'Automações' })).toHaveAttribute('href', '/automations');
    });

    it('renders OverviewTab without omnichannel communications CTA and directs follow-up to history', () => {
        const onViewHistory = vi.fn();

        render(
            <OverviewTab
                deal={makeDeal()}
                onViewStakeholders={vi.fn()}
                onViewProducts={vi.fn()}
                onViewHistory={onViewHistory}
            />,
        );

        expect(screen.queryByText(/Comunicações/i)).toBeNull();
        expect(screen.queryByText(/Omnichannel/i)).toBeNull();

        const historyButton = screen.getByRole('button', { name: /Ver histórico/i });
        fireEvent.click(historyButton);
        expect(onViewHistory).toHaveBeenCalledTimes(1);
    });

    it('cannot dynamically import removed Service Desk, gamification, or omnichannel routes and modules', async () => {
        const removedSpecifiers = [
            '../src/app/api/crm/service-desk/route',
            '../src/app/api/crm/gamification/route',
            '../src/app/(dashboard)/service-desk/page',
            '../src/app/(dashboard)/service-desk/knowledge/page',
            '../src/api-clients/service-desk',
            '../src/api-clients/gamification',
            '../src/components/omnichannel/SmartTimeline',
            '../src/types/serviceDesk',
            '@crm/back/api/service-desk',
            '@crm/back/api/gamification',
            '@crm/back/services/ServiceDeskService',
            '@crm/back/services/GamificationService',
            '@crm/back/contracts/serviceDesk',
        ];

        for (const specifier of removedSpecifiers) {
            await expect(import(/* @vite-ignore */ specifier)).rejects.toThrow();
        }
    });

    it('removes orphan Service Desk permissions from all roles in the permission matrix', () => {
        const roles: Role[] = ['admin', 'vendedor', 'operacoes'];
        const removedPermissions = [
            'service_desk:access',
            'service_desk:acknowledge_escalation',
        ] as unknown as Permission[];

        for (const role of roles) {
            const granted = permissionsForRole(role) as readonly string[];
            expect(granted.some((permission) => permission.startsWith('service_desk:'))).toBe(false);

            for (const removed of removedPermissions) {
                expect(roleAllowsPermission(role, removed)).toBe(false);
            }
        }
    });

    it('does not include Service Desk, omnichannel, or gamification tables in the Drizzle schema', () => {
        const schemaKeys = Object.keys(drizzleSchema);
        expect(schemaKeys).toContain('organizations');
        expect(
            schemaKeys.some((key) =>
                /service.?desk|ticket|sla|knowledge|gamif|badge|score|omni/i.test(key),
            ),
        ).toBe(false);
    });
});
