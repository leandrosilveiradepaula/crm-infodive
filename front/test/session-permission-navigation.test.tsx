import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContextType, Permission, Role } from '@crm/back/contracts/auth';
import { Sidebar } from '@/components/layout/Sidebar';
import { AuthContext } from '@/components/providers/AuthProvider';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { CommandBar } from '@/components/layout/CommandBar';

const mocks = vi.hoisted(() => ({ pathname: '/pipeline' }));
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useDeals', () => ({ useDeals: () => ({ deals: [], updateDealStage: vi.fn() }) }));
vi.mock('@/api-clients/dashboard', () => ({ searchGlobal: vi.fn() }));

function session(role: Role, permissions: Permission[], loading = false): AuthContextType {
    return {
        user: { id: 'synthetic-user' },
        profile: { id: 'synthetic-user', full_name: 'Pessoa sintética', avatar_url: null, role },
        loading, isAdmin: role === 'admin', permissions, signOut: async () => undefined,
    };
}

describe('menu and actions consume session capabilities', () => {
    it('shows the audit destination only with the session audit:view capability', () => {
        mocks.pathname = '/audit';
        const view = (permissions: Permission[]) => <AuthContext.Provider value={session('admin', permissions)}>
            <Sidebar isMobileMenuOpen setIsMobileMenuOpen={vi.fn()} isCollapsed={false} />
        </AuthContext.Provider>;
        const { rerender } = render(view(['audit:view']));
        expect(screen.getByRole('link', { name: 'Auditoria' })).toHaveAttribute('href', '/audit');
        rerender(view([]));
        expect(screen.queryByRole('link', { name: 'Auditoria' })).toBeNull();
    });

    it('hides operations quick writes while preserving permitted command navigation', () => {
        const scroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
        try {
            render(<AuthContext.Provider value={session('operacoes', ['deals:read', 'clients:read', 'dashboard:read'])}>
                <CommandBar open onOpenChange={vi.fn()} />
            </AuthContext.Provider>);
            expect(screen.queryByText('Criar Nova Oportunidade')).toBeNull();
            expect(screen.queryByText('Cadastrar Nova Empresa')).toBeNull();
            expect(screen.queryByText('Mover Oportunidade...')).toBeNull();
            expect(screen.getByText('Pipeline')).toBeInTheDocument();
            expect(screen.getByText('Empresas')).toBeInTheDocument();
        } finally {
            if (scroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scroll);
            else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
        }
    });

    it('shows commercial seller navigation and hides administration', () => {
        mocks.pathname = '/pipeline';
        render(<AuthContext.Provider value={session('vendedor', ['deals:read', 'leads:read', 'clients:read', 'contacts:read'])}>
            <Sidebar isMobileMenuOpen setIsMobileMenuOpen={vi.fn()} isCollapsed={false} />
        </AuthContext.Provider>);
        expect(screen.getByRole('link', { name: 'Pipeline' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Leads' })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'Administração' })).toBeNull();
    });

    it('removes denied links from an operations area and uses the first allowed destination', () => {
        mocks.pathname = '/pipeline';
        render(<AuthContext.Provider value={session('operacoes', ['deals:read', 'clients:read', 'contacts:read', 'orders:read', 'products:read'])}>
            <Sidebar isMobileMenuOpen setIsMobileMenuOpen={vi.fn()} isCollapsed={false} />
        </AuthContext.Provider>);
        expect(screen.getByRole('link', { name: 'Pipeline' })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'Leads' })).toBeNull();
        expect(screen.queryByRole('link', { name: 'Relacionamento' })).toBeNull();
        expect(screen.queryByRole('link', { name: 'Administração' })).toBeNull();
        expect(screen.getByRole('link', { name: 'Receita' })).toHaveAttribute('href', '/sales');
    });

    it('does not infer grants from an admin label, and revokes rendered actions on session refresh', () => {
        const view = (permissions: Permission[], loading = false) => <AuthContext.Provider value={session('admin', permissions, loading)}>
            <Sidebar isMobileMenuOpen setIsMobileMenuOpen={vi.fn()} isCollapsed={false} />
            <PermissionGate permission="settings:manage_users" fallback={<span>Sem acesso</span>}><button>Gerenciar equipe</button></PermissionGate>
        </AuthContext.Provider>;
        mocks.pathname = '/settings';
        const { rerender } = render(view(['settings:manage_organization', 'settings:manage_users']));
        expect(screen.getByRole('link', { name: 'Administração' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Gerenciar equipe' })).toBeInTheDocument();
        rerender(view([]));
        expect(screen.queryByRole('link', { name: 'Administração' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Gerenciar equipe' })).toBeNull();
        expect(screen.getByText('Sem acesso')).toBeInTheDocument();
        rerender(view(['settings:manage_users'], true));
        expect(screen.queryByRole('button', { name: 'Gerenciar equipe' })).toBeNull();
    });
});
