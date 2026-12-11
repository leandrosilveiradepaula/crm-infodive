import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicProposal } from '@crm/back/contracts/public-proposal';

const mocks = vi.hoisted(() => ({ createProposalLink: vi.fn(), readPublicProposal: vi.fn(), success: vi.fn() }));
vi.mock('next/navigation', () => ({ useParams: () => ({ token: 'a'.repeat(43) }) }));
vi.mock('@/api-clients/public-proposal', () => ({
    createProposalLink: mocks.createProposalLink, readPublicProposal: mocks.readPublicProposal,
}));
// jsdom has no canvas.
vi.mock('react-signature-canvas', () => ({ default: () => null }));
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: vi.fn(), info: vi.fn() } }));

import PublicProposalPage from '@/app/proposals/public/[token]/page';
import ExpiredPortalLinkPage from '@/app/portal/[id]/page';
import { ProposalPublicLinkCard } from '@/components/proposals/ProposalPublicLinkCard';
import { RpcClientError } from '@/api-clients/rpc-client';

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const proposal: PublicProposal = {
    number: 'PROP-2026-0001', version: 1, status: 'viewed', allow_signature: false, signed_at: null,
    title: 'Synthetic proposal', deal_title: 'Synthetic project', customer_name: 'Synthetic company',
    created_at: '2026-06-15T12:00:00.000Z', expires_at: '2026-07-15T12:00:00.000Z', delivery_forecast: null,
    owner: { name: 'Synthetic seller', email: 'seller@example.invalid' },
    content: {
        activeSections: ['custom_notes'],
        editableTexts: {
            proposalTitle: 'Synthetic proposal', confidentialityText: '', differentials: [], priceStudyValidity: '',
            generalNotes: '', customNotesTitle: 'Synthetic notes', customNotesContent: 'Synthetic body',
        },
        config: { showBillingInfo: false, isPriceStudy: false, billingOverrides: {} },
    },
    items: [], distributors: [], brand: { name: 'Synthetic brand', cnpj: '', primary_color: null, secondary_color: null },
    logo_url: null, total_cents: 250_000, currency: 'BRL',
};

describe('public link screens (Story 7.3)', () => {
    it('shows the Proposal with the responsible person and the delivery forecast', async () => {
        mocks.readPublicProposal.mockResolvedValue(proposal);
        render(<PublicProposalPage />);
        expect(await screen.findByRole('heading', { name: 'Synthetic proposal' })).toBeTruthy();
        expect(screen.getByRole('link', { name: 'seller@example.invalid' }).getAttribute('href')).toBe('mailto:seller@example.invalid');
        expect(screen.getByText('A definir')).toBeTruthy();
        expect(screen.getByText('R$ 2.500,00')).toBeTruthy();
        expect(screen.getByText('Synthetic body')).toBeTruthy();
    });

    it('offers the signature only when the Seller allowed it', async () => {
        mocks.readPublicProposal.mockResolvedValue(proposal);
        render(<PublicProposalPage />);
        await screen.findByRole('heading', { name: 'Synthetic proposal' });
        expect(screen.queryByRole('button', { name: 'Assinar proposta' })).toBeNull();
        cleanup();
        mocks.readPublicProposal.mockResolvedValue({ ...proposal, allow_signature: true });
        render(<PublicProposalPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Assinar proposta' }));
        expect(screen.getByRole('dialog', { name: 'Assinar Proposta' })).toBeTruthy();
    });

    it('formats the delivery forecast as a calendar date', async () => {
        mocks.readPublicProposal.mockResolvedValue({ ...proposal, delivery_forecast: '2027-03-01' });
        render(<PublicProposalPage />);
        expect(await screen.findByText('01/03/2027')).toBeTruthy();
    });

    it.each([
        ['CRM_NOT_FOUND', 'Este link é inválido ou expirou.', 'Link indisponível'],
        ['CRM_RATE_LIMITED', 'Tente novamente mais tarde.', 'Muitos acessos'],
    ] as const)('explains %s to the client', async (code, message, title) => {
        mocks.readPublicProposal.mockRejectedValue(new RpcClientError(code, message));
        render(<PublicProposalPage />);
        expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
        expect(screen.getByRole('alert').textContent).toContain(message);
    });

    it('tells whoever opens an old portal link that it expired', () => {
        render(<ExpiredPortalLinkPage />);
        expect(screen.getByRole('heading', { name: 'Este link expirou' })).toBeTruthy();
    });

    it('creates a link with the delivery forecast and copies it', async () => {
        const writeText = vi.fn(async () => {});
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        mocks.createProposalLink.mockResolvedValue({ token: 'new-token', expires_at: '2026-07-15T12:00:00.000Z' });
        render(<ProposalPublicLinkCard proposalId="proposal-1" />);
        fireEvent.change(screen.getByLabelText('Previsão de entrega (opcional)'), { target: { value: '2027-03-01' } });
        fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
        const url = `${window.location.origin}/proposals/public/new-token`;
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
        expect(mocks.createProposalLink).toHaveBeenCalledWith('proposal-1', { delivery_forecast: '2027-03-01' });
        expect((screen.getByLabelText('Link público da proposta') as HTMLInputElement).value).toBe(url);
    });
});
