import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proposal } from '@crm/back/contracts/proposal';

const mocks = vi.hoisted(() => ({ push: vi.fn(), getProposal: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/api-clients/proposals', () => ({ getProposal: mocks.getProposal }));

import { ViewProposalActionsTab } from '@/components/proposals/ViewProposalActionsTab';
import { ProposalVersionHistory } from '@/components/proposals/ProposalVersionHistory';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const proposal = (changes: Partial<Proposal> = {}) => ({
    id: 'proposal-1', deal_id: 'deal-1', number: 'PROP-2026-0001', status: 'draft', version: 2, revision: 3, ...changes,
}) as Proposal;

function renderActions(current: Proposal) {
    const onUpdateStatus = vi.fn(async () => {});
    const onNewVersion = vi.fn();
    render(<ViewProposalActionsTab proposal={current} exporting={null}
        onNewVersion={onNewVersion} onSend={vi.fn()} onExport={vi.fn()}
        onUpdateStatus={onUpdateStatus} getStatusInfo={(status) => ({ label: status, color: '' })} />);
    return { onUpdateStatus, onNewVersion };
}

describe('Proposal screens (Story 7.1)', () => {
    it('records a manual acceptance with the current revision and offers no public link for a draft', async () => {
        const { onUpdateStatus } = renderActions(proposal());
        expect(screen.queryByRole('button', { name: /Copiar Link/i })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Registrar aceite manual' }));
        await waitFor(() => expect(onUpdateStatus).toHaveBeenCalledWith('proposal-1', { status: 'signed', revision: 3 }));
        expect(screen.queryByRole('button', { name: 'Marcar como recusada' })).toBeNull();
    });

    it.each(['sent', 'viewed', 'signed'] as const)('offers the public link on a %s Proposal', (status) => {
        renderActions(proposal({ status, signed_source: status === 'signed' ? 'manual' : null }));
        expect(screen.getByRole('button', { name: 'Copiar link' })).toBeTruthy();
    });

    it('lets a sent Proposal be refused', async () => {
        const { onUpdateStatus } = renderActions(proposal({ status: 'sent' }));
        fireEvent.click(screen.getByRole('button', { name: 'Marcar como recusada' }));
        await waitFor(() => expect(onUpdateStatus).toHaveBeenCalledWith('proposal-1', { status: 'rejected', revision: 3 }));
    });

    it('offers no change on a signed Proposal', () => {
        renderActions(proposal({ status: 'signed', signed_source: 'manual' }));
        expect(screen.getByRole('heading', { name: 'Situação: Aceite manual' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Editar|aceite|recusada/i })).toBeNull();
        expect((screen.getByRole('button', { name: 'Liberar para o Cliente' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('shows who signed by the public link', () => {
        renderActions(proposal({ status: 'signed', signed_source: 'public_link', signer: {
            name: 'Maria Assinante', email: 'maria@example.invalid', company: 'Cliente QA', title: null, signed_at: '2027-01-02T10:00:00.000Z',
        } }));
        expect(screen.getByText(/Assinada pelo link por Maria Assinante, Cliente QA \(maria@example\.invalid\) em 02\/01\/2027/)).toBeTruthy();
    });

    it('lists the versions of the Proposal and restores an older one into the editor', async () => {
        const version = (number: number) => ({ version: number, title: `Título ${number}`, total_cents: 100, currency: 'BRL', created_at: '2026-06-15T12:00:00.000Z' });
        mocks.getProposal.mockResolvedValue({ versions: [version(1), version(2)] });
        render(<ProposalVersionHistory proposal={proposal()} />);
        await screen.findByRole('heading', { name: 'Versão 2 (atual)' });
        fireEvent.click(screen.getByRole('button', { name: 'Restaurar Versão' }));
        expect(mocks.push).toHaveBeenCalledWith('/pipeline/proposals/editor/deal-1?proposalId=proposal-1&version=1');
    });
});
