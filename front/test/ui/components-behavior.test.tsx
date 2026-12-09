import { permissionsForRole } from '../../../back/src/domain/permission-matrix';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContextType, Profile, Role } from '@crm/back/contracts/auth';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { SupplierCostReferences } from '@/components/pipeline/product-row/SupplierCostReferences';
import { AuthContext, AuthProvider } from '@/components/providers/AuthProvider';
import { ThemeProvider, useTheme } from '@/components/providers/ThemeProvider';
import { ConnectEmailButton } from '@/components/settings/ConnectEmailButton';
import { useAuth } from '@/hooks/useAuth';

const mocks = vi.hoisted(() => ({
    pathname: '/pipeline',
    routerPush: vi.fn(),
    toastError: vi.fn(),
    toastSuccess: vi.fn(),
    updateUserTheme: vi.fn(),
    getSupplierCostReferences: vi.fn(),
}));

vi.mock('next/navigation', () => ({
    usePathname: () => mocks.pathname,
    useRouter: () => ({
        push: mocks.routerPush,
        replace: vi.fn(),
        refresh: vi.fn(),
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

vi.mock('@/api-clients/theme', () => ({
    updateUserTheme: mocks.updateUserTheme,
}));

vi.mock('@/api-clients/price-lists', () => ({
    getSupplierCostReferences: mocks.getSupplierCostReferences,
}));

function makeAuthContext(role: Role | null, overrides: Partial<AuthContextType> = {}): AuthContextType {
    const profile: Profile | null = role
        ? {
              id: 'user-1',
              full_name: 'Ana Lima',
              avatar_url: null,
              role,
              organization_id: 'org-1',
          }
        : null;

    return {
        user: profile ? { id: profile.id, email: 'ana@infodive.com.br' } : null,
        profile,
        loading: false,
        isAdmin: role === 'admin',
        permissions: permissionsForRole(role),
        signOut: async () => undefined,
        ...overrides,
    };
}

function AuthConsumerProbe() {
    const { user, profile, loading, isAdmin, permissions, signOut } = useAuth();
    return (
        <div>
            <span data-testid="auth-loading">{String(loading)}</span>
            <span data-testid="auth-user">{user?.id ?? 'none'}</span>
            <span data-testid="auth-role">{profile?.role ?? 'none'}</span>
            <span data-testid="auth-admin">{String(isAdmin)}</span>
            <span data-testid="auth-manager">{String(permissions.includes('settings:manage_users'))}</span>
            <button type="button" onClick={() => void signOut()}>
                Sair
            </button>
        </div>
    );
}

function ThemeConsumerProbe() {
    const { theme, toggleTheme, setTheme } = useTheme();
    return (
        <div>
            <span data-testid="theme-value">{theme}</span>
            <button type="button" onClick={toggleTheme}>
                Alternar tema
            </button>
            <button type="button" onClick={() => setTheme('dark')}>
                Ativar escuro
            </button>
            <button type="button" onClick={() => setTheme('light')}>
                Ativar claro
            </button>
        </div>
    );
}

describe('PermissionGate', () => {
    it('renders children when allowed by single or any-of permissions, and renders fallback or null when denied', () => {
        const { rerender } = render(
            <AuthContext.Provider value={makeAuthContext('vendedor')}>
                <PermissionGate permission="deals:create">
                    <button type="button">Nova Oportunidade</button>
                </PermissionGate>
                <PermissionGate permission={['deals:delete', 'deals:edit']}>
                    <span>Pode editar negócio</span>
                </PermissionGate>
                <PermissionGate
                    permission="settings:manage_users"
                    fallback={<p>Acesso restrito a administradores</p>}
                >
                    <span>Painel Admin</span>
                </PermissionGate>
                <PermissionGate permission="audit:view">
                    <span>Logs de Auditoria</span>
                </PermissionGate>
            </AuthContext.Provider>,
        );

        expect(screen.getByRole('button', { name: 'Nova Oportunidade' })).toBeInTheDocument();
        expect(screen.getByText('Pode editar negócio')).toBeInTheDocument();
        expect(screen.queryByText('Painel Admin')).not.toBeInTheDocument();
        expect(screen.getByText('Acesso restrito a administradores')).toBeInTheDocument();
        expect(screen.queryByText('Logs de Auditoria')).not.toBeInTheDocument();

        rerender(
            <AuthContext.Provider value={makeAuthContext('admin')}>
                <PermissionGate
                    permission="settings:manage_users"
                    fallback={<p>Acesso restrito a administradores</p>}
                >
                    <span>Painel Admin</span>
                </PermissionGate>
            </AuthContext.Provider>,
        );

        expect(screen.getByText('Painel Admin')).toBeInTheDocument();
        expect(screen.queryByText('Acesso restrito a administradores')).not.toBeInTheDocument();
    });
});

describe('AuthProvider', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.pathname = '/pipeline';
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('fetches /api/auth/me, exposes authenticated user/profile flags, and signs out cleanly', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        isLoggedIn: true,
                        permissions: ['settings:manage_users'],
                        userId: 'user-admin',
                        profile: {
                            id: 'user-admin',
                            full_name: 'Admin User',
                            avatar_url: null,
                            role: 'admin',
                            organization_id: 'org-1',
                        },
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } },
                ),
            )
            .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        const user = userEvent.setup();
        render(
            <AuthProvider>
                <AuthConsumerProbe />
            </AuthProvider>,
        );

        await waitFor(() => expect(screen.getByTestId('auth-loading')).toHaveTextContent('false'));
        expect(fetchMock).toHaveBeenCalledWith('/api/auth/me');
        expect(screen.getByTestId('auth-user')).toHaveTextContent('user-admin');
        expect(screen.getByTestId('auth-role')).toHaveTextContent('admin');
        expect(screen.getByTestId('auth-admin')).toHaveTextContent('true');
        expect(screen.getByTestId('auth-manager')).toHaveTextContent('true');

        await user.click(screen.getByRole('button', { name: 'Sair' }));

        await waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith('/login'));
        expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' });
        expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
    });

    it('redirects to the tenant Microsoft logout URL when /api/auth/logout returns redirectTo', async () => {
        const msLogoutUrl = 'https://login.microsoftonline.com/11111111-2222-4333-8444-555555555555/oauth2/v2.0/logout?post_logout_redirect_uri=https%3A%2F%2Fcrm.example.invalid%2Flogin';
        const assignSpy = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign: assignSpy });
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        isLoggedIn: true,
                        permissions: ['deals:edit'],
                        userId: 'user-seller',
                        profile: { id: 'user-seller', full_name: 'Seller', avatar_url: null, role: 'vendedor', organization_id: 'org-1' },
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } },
                ),
            )
            .mockResolvedValueOnce(
                new Response(JSON.stringify({ ok: true, redirectTo: msLogoutUrl }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                }),
            );
        vi.stubGlobal('fetch', fetchMock);

        const user = userEvent.setup();
        render(
            <AuthProvider>
                <AuthConsumerProbe />
            </AuthProvider>,
        );

        await waitFor(() => expect(screen.getByTestId('auth-loading')).toHaveTextContent('false'));
        await user.click(screen.getByRole('button', { name: 'Sair' }));

        await waitFor(() => expect(assignSpy).toHaveBeenCalledWith(msLogoutUrl));
        expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
    });

    it('handles unauthenticated 401 responses cleanly without throwing', async () => {
        const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }));
        vi.stubGlobal('fetch', fetchMock);

        render(
            <AuthProvider>
                <AuthConsumerProbe />
            </AuthProvider>,
        );

        await waitFor(() => expect(screen.getByTestId('auth-loading')).toHaveTextContent('false'));
        expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
        expect(screen.getByTestId('auth-role')).toHaveTextContent('none');
        expect(screen.getByTestId('auth-admin')).toHaveTextContent('false');
        expect(screen.getByTestId('auth-manager')).toHaveTextContent('false');
    });

    it('skips /api/auth/me fetch on public routes', async () => {
        mocks.pathname = '/login';
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        render(
            <AuthProvider>
                <AuthConsumerProbe />
            </AuthProvider>,
        );

        await waitFor(() => expect(screen.getByTestId('auth-loading')).toHaveTextContent('false'));
        expect(fetchMock).not.toHaveBeenCalled();
        expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
    });
});

describe('ThemeProvider', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        document.documentElement.classList.remove('dark');
        delete document.documentElement.dataset.themeSaveState;
    });

    it('toggles dark class on documentElement and marks data-theme-save-state as saved on success', async () => {
        mocks.updateUserTheme.mockResolvedValue({ success: true });
        const user = userEvent.setup();

        render(
            <ThemeProvider initialTheme="light">
                <ThemeConsumerProbe />
            </ThemeProvider>,
        );

        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(screen.getByTestId('theme-value')).toHaveTextContent('light');

        await user.click(screen.getByRole('button', { name: 'Alternar tema' }));

        await waitFor(() =>
            expect(document.documentElement.dataset.themeSaveState).toBe('saved'),
        );
        expect(mocks.updateUserTheme).toHaveBeenCalledWith('dark');
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(screen.getByTestId('theme-value')).toHaveTextContent('dark');
        expect(mocks.toastError).not.toHaveBeenCalled();
    });

    it('rolls back documentElement class, sets data-theme-save-state=failed, and toasts error on persistence failure', async () => {
        mocks.updateUserTheme.mockRejectedValueOnce(new Error('Network error'));
        const user = userEvent.setup();

        render(
            <ThemeProvider initialTheme="light">
                <ThemeConsumerProbe />
            </ThemeProvider>,
        );

        await user.click(screen.getByRole('button', { name: 'Alternar tema' }));

        await waitFor(() =>
            expect(document.documentElement.dataset.themeSaveState).toBe('failed'),
        );
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(screen.getByTestId('theme-value')).toHaveTextContent('light');
        expect(mocks.toastError).toHaveBeenCalledWith(
            'Não foi possível salvar o tema. A aparência anterior foi restaurada.',
        );
    });

    it('does not roll back a newer successful theme choice when an earlier stale request fails', async () => {
        let rejectFirst: ((reason: Error) => void) | undefined;
        let resolveSecond: ((value: { success: boolean }) => void) | undefined;

        mocks.updateUserTheme
            .mockImplementationOnce(
                () =>
                    new Promise<{ success: boolean }>((_resolve, reject) => {
                        rejectFirst = reject;
                    }),
            )
            .mockImplementationOnce(
                () =>
                    new Promise<{ success: boolean }>((resolve) => {
                        resolveSecond = resolve;
                    }),
            );

        const user = userEvent.setup();
        render(
            <ThemeProvider initialTheme="light">
                <ThemeConsumerProbe />
            </ThemeProvider>,
        );

        await user.click(screen.getByRole('button', { name: 'Ativar escuro' }));
        expect(document.documentElement.dataset.themeSaveState).toBe('saving');

        await user.click(screen.getByRole('button', { name: 'Ativar claro' }));
        resolveSecond?.({ success: true });

        await waitFor(() =>
            expect(document.documentElement.dataset.themeSaveState).toBe('saved'),
        );

        rejectFirst?.(new Error('Stale timeout'));
        await Promise.resolve();

        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(document.documentElement.dataset.themeSaveState).toBe('saved');
        expect(mocks.toastError).not.toHaveBeenCalled();
    });

    it('throws when useTheme is called outside ThemeProvider', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        expect(() => render(<ThemeConsumerProbe />)).toThrow(
            'useTheme must be used within a ThemeProvider',
        );
        errorSpy.mockRestore();
    });
});

describe('ConnectEmailButton', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('requests /api/emails/connect and redirects via window.location.assign on URL response', async () => {
        const assignMock = vi.fn();
        const originalLocation = window.location;
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: {
                assign: assignMock,
            },
        });

        try {
            const fetchMock = vi.fn().mockResolvedValueOnce(
                new Response(
                    JSON.stringify({ url: 'https://login.microsoftonline.com/oauth2/authorize' }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } },
                ),
            );
            vi.stubGlobal('fetch', fetchMock);

            const user = userEvent.setup();
            render(<ConnectEmailButton />);

            const button = screen.getByRole('button', { name: /Conectar Office 365/i });
            await user.click(button);

            await waitFor(() =>
                expect(assignMock).toHaveBeenCalledWith(
                    'https://login.microsoftonline.com/oauth2/authorize',
                ),
            );
            expect(fetchMock).toHaveBeenCalledWith('/api/emails/connect', {
                credentials: 'same-origin',
            });
            expect(mocks.toastError).not.toHaveBeenCalled();
        } finally {
            Object.defineProperty(window, 'location', {
                configurable: true,
                value: originalLocation,
            });
        }
    });

    it('shows error toast and resets loading state when /api/emails/connect fails', async () => {
        const fetchMock = vi.fn().mockResolvedValueOnce(
            new Response(JSON.stringify({ error: 'Tenant Microsoft não configurado.' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' },
            }),
        );
        vi.stubGlobal('fetch', fetchMock);

        const user = userEvent.setup();
        render(<ConnectEmailButton />);

        const button = screen.getByRole('button', { name: /Conectar Office 365/i });
        await user.click(button);

        await waitFor(() =>
            expect(mocks.toastError).toHaveBeenCalledWith('Tenant Microsoft não configurado.'),
        );
        expect(screen.getByRole('button', { name: /Conectar Office 365/i })).toBeEnabled();
    });
});

describe('SupplierCostReferences', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders nothing without a session cost-read grant', () => {
        const { container } = render(
            <AuthContext.Provider value={makeAuthContext(null)}>
                <SupplierCostReferences productId="prod-1" />
            </AuthContext.Provider>,
        );

        expect(container.firstChild).toBeNull();
        expect(mocks.getSupplierCostReferences).not.toHaveBeenCalled();
    });

    it('displays BRL and USD supplier cost references when expanded by an authorized user', async () => {
        mocks.getSupplierCostReferences.mockResolvedValueOnce({
            success: true,
            data: [
                {
                    batchId: 'batch-brl',
                    listName: 'Tabela Lenovo Q2 BRL',
                    manufacturer: 'Lenovo',
                    currency: 'BRL',
                    amount: '12500.00',
                    uploadedAt: '2026-05-01T12:00:00Z',
                },
                {
                    batchId: 'batch-usd',
                    listName: 'Tabela IBM Storage USD',
                    manufacturer: 'IBM',
                    currency: 'USD',
                    amount: '3400.50',
                    uploadedAt: '2026-04-20T12:00:00Z',
                },
            ],
            matched: 2,
            scanned: 4,
            total: 4,
        });

        const user = userEvent.setup();
        render(
            <AuthContext.Provider value={makeAuthContext('vendedor')}>
                <SupplierCostReferences productId="prod-1" />
            </AuthContext.Provider>,
        );

        await user.click(screen.getByRole('button', { name: 'Consultar referências' }));

        await waitFor(() => expect(screen.getByText('BRL 12500.00')).toBeInTheDocument());
        expect(mocks.getSupplierCostReferences).toHaveBeenCalledWith('prod-1');
        expect(screen.getByText('Tabela Lenovo Q2 BRL')).toBeInTheDocument();
        expect(screen.getByText('Tabela IBM Storage USD')).toBeInTheDocument();
        expect(screen.getByText('USD 3400.50')).toBeInTheDocument();
        expect(
            screen.getByText(/Consultadas 4 de 4 importações com custos\. 2 referências encontradas/),
        ).toBeInTheDocument();
    });

    it('displays explicit empty state when no priced batches exist and recovers from query errors', async () => {
        mocks.getSupplierCostReferences
            .mockResolvedValueOnce({ success: false, error: 'Erro temporário' })
            .mockResolvedValueOnce({
                success: true,
                data: [],
                matched: 0,
                scanned: 3,
                total: 3,
            });

        const user = userEvent.setup();
        render(
            <AuthContext.Provider value={makeAuthContext('admin')}>
                <SupplierCostReferences productId="prod-empty" />
            </AuthContext.Provider>,
        );

        await user.click(screen.getByRole('button', { name: 'Consultar referências' }));

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent(
                'Não foi possível consultar as referências.',
            ),
        );

        await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

        await waitFor(() =>
            expect(
                screen.getByText(
                    'Nenhuma referência de custo nas importações consultadas. O produto continua disponível no catálogo.',
                ),
            ).toBeInTheDocument(),
        );
        expect(mocks.getSupplierCostReferences).toHaveBeenCalledTimes(2);
    });
});
