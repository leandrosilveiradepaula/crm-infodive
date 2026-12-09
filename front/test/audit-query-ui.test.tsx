import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditQueryResult } from '@crm/back/contracts/audit-query';
import { AuditLogTab } from '@/components/settings/AuditLogTab';

const mocks = vi.hoisted(() => ({ events: vi.fn(), options: vi.fn(), allowed: true }));
vi.mock('@/api-clients/audit', () => ({ getAuditEvents: mocks.events, getAuditFilterOptions: mocks.options }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => mocks.allowed }) }));

const ID = '11111111-1111-4111-8111-111111111111';
const PERSON = '22222222-2222-4222-8222-222222222222';
const cursor = { id: ID, occurredAt: '2026-12-01T12:00:00.123456Z' };
const page: AuditQueryResult = { events: [{ id: ID, actorId: PERSON, actorName: 'Pessoa sintética', action: 'profile.created',
    entity: 'profiles', entityId: ID, occurredAt: cursor.occurredAt }], nextCursor: cursor };

describe('audit filters and paginated presentation', () => {
    beforeEach(() => {
        vi.clearAllMocks(); mocks.allowed = true;
        mocks.events.mockResolvedValue(page);
        mocks.options.mockResolvedValue({ people: [{ id: PERSON, name: 'Pessoa sintética' }], actions: ['profile.created', 'profile.updated'] });
    });

    it('has labeled keyboard controls, sends applied filters and navigates with server cursors', async () => {
        const user = userEvent.setup();
        render(<AuditLogTab />);
        await screen.findByRole('table');
        await user.tab();
        expect(screen.getByLabelText('Início do período')).toHaveFocus();
        expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Próxima página' }));
        await waitFor(() => expect(mocks.events).toHaveBeenLastCalledWith({ pageSize: 25, cursor }));
        await screen.findByRole('table');
        expect(screen.getByText('Página 2')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Página anterior' }));
        await waitFor(() => expect(mocks.events).toHaveBeenLastCalledWith({ pageSize: 25, cursor: undefined }));
        await screen.findByRole('table');

        fireEvent.change(screen.getByLabelText('Início do período'), { target: { value: '2026-12-01T09:00' } });
        fireEvent.change(screen.getByLabelText('Fim do período'), { target: { value: '2026-12-02T09:00' } });
        await user.selectOptions(screen.getByLabelText('Pessoa'), PERSON);
        await user.selectOptions(screen.getByLabelText('Tipo de ação'), 'profile.updated');
        await user.selectOptions(screen.getByLabelText('Eventos por página'), '50');
        await user.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
        await waitFor(() => expect(mocks.events).toHaveBeenLastCalledWith({ pageSize: 50, actorId: PERSON, action: 'profile.updated',
            from: new Date('2026-12-01T09:00').toISOString(), to: new Date('2026-12-02T09:00').toISOString() }));
        await screen.findByRole('table');
        expect(screen.getByText('Página 1')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
        await waitFor(() => expect(mocks.events).toHaveBeenLastCalledWith({ pageSize: 25 }));
        expect(screen.getByLabelText('Pessoa')).toHaveValue('');
    });

    it('shows a real error, retries, and distinguishes empty results from failure', async () => {
        mocks.events.mockRejectedValueOnce(new Error('Sessão inválida. Entre novamente.'))
            .mockResolvedValueOnce({ events: [], nextCursor: null });
        const user = userEvent.setup(); render(<AuditLogTab />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Sessão inválida');
        expect(screen.queryByText('Nenhum evento encontrado para os filtros informados.')).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
        expect(await screen.findByText('Nenhum evento encontrado para os filtros informados.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled();
    });

    it('does not fetch protected metadata without audit:view', () => {
        mocks.allowed = false; render(<AuditLogTab />);
        expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão');
        expect(mocks.events).not.toHaveBeenCalled(); expect(mocks.options).not.toHaveBeenCalled();
    });
});
