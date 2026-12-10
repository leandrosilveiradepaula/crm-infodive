import { describe, expect, it } from 'vitest';
import { commercialDate, getReminderRule } from '../src/domain/activity-reminder';

describe('commercial activity reminder rules', () => {
    const now = new Date('2026-12-10T01:00:00Z');
    const opportunity = {
        stage: 'proposal' as const,
        stage_changed_at: new Date('2026-11-26T01:00:00Z'),
        expected_close_date: '2026-12-09',
    };

    it('treats forecasts as calendar dates in São Paulo', () => {
        expect(commercialDate(now)).toBe('2026-12-09');
        expect(getReminderRule(opportunity, now)).toBeNull();
        expect(getReminderRule({ ...opportunity, expected_close_date: '2026-12-08' }, now)).toBe('past_close_date');
    });

    it('uses the opportunity rule boundary and prioritizes a past closing date', () => {
        const stale = { ...opportunity, stage_changed_at: new Date(opportunity.stage_changed_at.getTime() - 1) };
        expect(getReminderRule(stale, now)).toBe('stagnant_stage');
        expect(getReminderRule({ ...stale, expected_close_date: '2026-12-08' }, now)).toBe('past_close_date');
        expect(getReminderRule({ ...stale, stage: 'won' }, now)).toBeNull();
        expect(getReminderRule({ ...stale, stage: 'lost' }, now)).toBeNull();
    });
});
