import { describe, expect, it } from 'vitest';
import { opportunityFollowUp } from '../src/domain/opportunity-follow-up';

const deal = { id: '11111111-1111-4111-8111-111111111111', owner_id: '22222222-2222-4222-8222-222222222222' };
// 1 April 02:59 UTC is still 31 March in São Paulo.
const now = new Date('2026-04-01T02:59:00Z');

describe('automatic follow-up activity (Story 6.7)', () => {
    it('creates a first-contact task for the owner, due on the São Paulo day', () => {
        expect(opportunityFollowUp({ ...deal, stage: 'qualification' }, 'created', now)).toEqual({
            owner_id: deal.owner_id, deal_id: deal.id, title: 'Primeiro contato', type: 'task', priority: 'medium',
            source: 'automation', due_date: '2026-03-31', dedup_key: `deal:${deal.id}:stage:qualification`,
        });
    });
    it('asks to review a stage change, keyed by opportunity and stage', () => {
        expect(opportunityFollowUp({ ...deal, stage: 'proposal' }, 'stage_changed', now)).toMatchObject({
            title: 'Revisar mudança de etapa', dedup_key: `deal:${deal.id}:stage:proposal`,
        });
    });
    it.each(['won', 'lost'] as const)('creates nothing for a %s opportunity', (stage) => {
        expect(opportunityFollowUp({ ...deal, stage }, 'stage_changed', now)).toBeNull();
    });
});
