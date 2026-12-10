import { describe, expect, it } from 'vitest';
import { changeProposalStatusSchema, proposalContentSchema, saveProposalSchema } from '../src/contracts/proposal-document';
import { canTransitionProposal, formatProposalNumber, isProposalFrozen, proposalHasHistory, proposalYear } from '../src/domain/proposal';
import { proposalContent } from './fixtures/proposal';

describe('Proposal rules (Story 7.1)', () => {
    it('allows release, rejection and manual acceptance, and nothing after a signature', () => {
        expect(canTransitionProposal('draft', 'sent')).toBe(true);
        expect(canTransitionProposal('sent', 'rejected')).toBe(true);
        expect(canTransitionProposal('viewed', 'signed')).toBe(true);
        expect(canTransitionProposal('draft', 'signed')).toBe(true);
        expect(canTransitionProposal('draft', 'rejected')).toBe(false);
        expect(canTransitionProposal('rejected', 'signed')).toBe(false);
        for (const to of ['draft', 'sent', 'viewed', 'rejected', 'signed'] as const) {
            expect(canTransitionProposal('signed', to)).toBe(false);
        }
        expect(isProposalFrozen('signed')).toBe(true);
        expect(isProposalFrozen('sent')).toBe(false);
    });

    it('treats only a never-sent draft as removable', () => {
        expect(proposalHasHistory({ status: 'draft', sent_at: null })).toBe(false);
        expect(proposalHasHistory({ status: 'draft', sent_at: new Date() })).toBe(true);
        expect(proposalHasHistory({ status: 'sent', sent_at: new Date() })).toBe(true);
    });

    it('numbers by the São Paulo year', () => {
        expect(proposalYear(new Date('2027-01-01T02:00:00Z'))).toBe(2026);
        expect(formatProposalNumber(2026, 7)).toBe('PROP-2026-0007');
        expect(formatProposalNumber(2026, 12345)).toBe('PROP-2026-12345');
    });

    it('accepts the editor content and refuses unknown fields, duplicated sections and monetary input', () => {
        expect(proposalContentSchema.safeParse(proposalContent()).success).toBe(true);
        expect(proposalContentSchema.safeParse({ ...proposalContent(), total: 1 }).success).toBe(false);
        expect(proposalContentSchema.safeParse({ ...proposalContent(), activeSections: ['cover', 'cover'] }).success).toBe(false);
        expect(proposalContentSchema.safeParse({ ...proposalContent(), activeSections: ['pricing'] }).success).toBe(false);
        const create = { mode: 'create', deal_id: '11111111-1111-4111-8111-111111111111', content: proposalContent() };
        expect(saveProposalSchema.safeParse(create).success).toBe(true);
        expect(saveProposalSchema.safeParse({ ...create, items: [] }).success).toBe(false);
        expect(saveProposalSchema.safeParse({ ...create, total_cents: 100 }).success).toBe(false);
    });

    it('never lets the caller set the viewed or draft status', () => {
        expect(changeProposalStatusSchema.safeParse({ status: 'signed', revision: 1 }).success).toBe(true);
        expect(changeProposalStatusSchema.safeParse({ status: 'viewed', revision: 1 }).success).toBe(false);
        expect(changeProposalStatusSchema.safeParse({ status: 'draft', revision: 1 }).success).toBe(false);
    });
});
