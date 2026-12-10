import { describe, expect, it } from 'vitest';
import { calculateCampaignProgress, type WonOpportunity } from '../src/domain/campaigns';

const campaign = { start_date: '2027-03-01', end_date: '2027-03-31', currency: 'BRL' as const, target_cents: 30_000 };
const win = (won_at: string, value_cents = 10_000, currency: 'BRL' | 'USD' = 'BRL'): WonOpportunity =>
    ({ won_at: new Date(won_at), value_cents, currency });

describe('campaign progress (Story 9.6)', () => {
    it('sums what was won in the period and rounds the share of the target to basis points', () => {
        expect(calculateCampaignProgress(campaign, [win('2027-03-10T12:00:00Z'), win('2027-03-11T12:00:00Z')]))
            .toEqual({ achieved_cents: 20_000, percent_bps: 6667, opportunity_count: 2 });
    });

    it('includes both end days as calendar days in São Paulo', () => {
        const inside = [win('2027-03-01T03:00:00Z', 1), win('2027-04-01T02:59:59Z', 2)];
        const outside = [win('2027-03-01T02:59:59Z', 100), win('2027-04-01T03:00:00Z', 200)];
        expect(calculateCampaignProgress(campaign, [...inside, ...outside]))
            .toMatchObject({ achieved_cents: 3, opportunity_count: 2 });
    });

    it('never converts another currency into the campaign currency', () => {
        expect(calculateCampaignProgress(campaign, [win('2027-03-10T12:00:00Z', 5_000, 'USD')]))
            .toEqual({ achieved_cents: 0, percent_bps: 0, opportunity_count: 0 });
    });

    it('reports more than 100% when the target was exceeded', () => {
        expect(calculateCampaignProgress(campaign, [win('2027-03-10T12:00:00Z', 45_000)]).percent_bps).toBe(15_000);
    });
});
