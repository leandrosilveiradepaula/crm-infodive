import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@crm/back/contracts/auth';

const auth = vi.hoisted(() => ({ loading: true, permissions: [] as Permission[] }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('next-themes', () => ({ useTheme: () => ({ theme: 'light', setTheme: vi.fn() }) }));
vi.mock('@/components/settings/OrganizationSettings', () => ({ OrganizationSettings: () => <p>Editor da Organização</p> }));
vi.mock('@/components/settings/ProfileSettings', () => ({ ProfileSettings: () => <p>Perfil pessoal</p> }));
vi.mock('@/components/settings/OrganizationThemeSettings', () => ({ OrganizationThemeSettings: () => <p>Aparência atual</p> }));
vi.mock('@/components/settings/UsersSettings', () => ({ UsersSettings: () => <p>Equipe</p> }));
vi.mock('@/components/settings/AuditLogTab', () => ({ AuditLogTab: () => <p>Auditoria</p> }));

import { SettingsClientPage } from '@/app/(dashboard)/settings/client-page';

beforeEach(() => { auth.loading = true; auth.permissions = []; });

describe('permission-aware settings tabs', () => {
    it('waits for permissions before selecting the organization editor for an Admin', () => {
        const { rerender } = render(<SettingsClientPage />);
        expect(screen.getByRole('status')).toHaveTextContent('Carregando configurações');
        auth.loading = false;
        auth.permissions = ['settings:manage_organization', 'settings:manage_users', 'audit:view'];
        rerender(<SettingsClientPage />);
        expect(screen.getByRole('tab', { name: 'Organização' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByText('Editor da Organização')).toBeInTheDocument();
        expect(screen.queryByRole('tab', { name: /Funil|Identidade|Segurança/i })).not.toBeInTheDocument();
    });

    it('keeps personal preferences available without displaying administrative tabs to an unprivileged profile', () => {
        auth.loading = false;
        render(<SettingsClientPage />);
        expect(screen.getByRole('tab', { name: 'Perfil' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('switch', { name: 'Modo escuro pessoal' })).toBeInTheDocument();
        expect(screen.queryByRole('tab', { name: /Organização|Equipe|Auditoria/i })).not.toBeInTheDocument();
    });
});
