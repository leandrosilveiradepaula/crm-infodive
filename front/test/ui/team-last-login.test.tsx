import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ team: vi.fn() }));
vi.mock('@/api-clients/settings', () => ({ getOrganizationTeam: mocks.team, updateUserProfile: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({
    user: { id: 'synthetic-provider-identity' }, profile: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
}) }));
vi.mock('@/components/settings/ArchiveUserModal', () => ({ ArchiveUserModal: () => null }));
vi.mock('@/components/settings/EditUserModal', () => ({ EditUserModal: () => null }));
import { UsersSettings } from '@/components/settings/UsersSettings';

beforeEach(() => vi.resetAllMocks());

describe('team real last login', () => {
    it('renders the server ISO timestamp as local time and null as Nunca entrou', async () => {
        mocks.team.mockResolvedValue([
            { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Admin Sintético', email: 'admin@synthetic.invalid',
                role: 'admin', roles: ['admin'], status: 'active', avatar: 'AS', lastLogin: '2026-12-01T12:00:00.000Z' },
            { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Pessoa sem login', email: 'never@synthetic.invalid',
                role: 'vendedor', roles: ['vendedor'], status: 'active', avatar: 'PS', lastLogin: null },
        ]);
        const { container } = render(<UsersSettings />);
        expect(await screen.findByText('Nunca entrou')).toBeInTheDocument();
        const timestamp = container.querySelector('time');
        expect(timestamp).toHaveAttribute('datetime', '2026-12-01T12:00:00.000Z');
        expect(timestamp).toHaveTextContent('09:00:00');
        expect(screen.getByTitle('Você')).toBeInTheDocument();
    });

    it('shows a fetch failure instead of pretending there are no team members', async () => {
        mocks.team.mockRejectedValue(new Error('Consulta indisponível.'));
        render(<UsersSettings />);
        expect(await screen.findByText('Consulta indisponível.')).toBeInTheDocument();
        expect(screen.queryByText('Nenhum usuário encontrado.')).not.toBeInTheDocument();
    });
});
