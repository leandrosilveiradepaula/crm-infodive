import type { Campaign, CampaignProgress } from '../contracts/campaign';
import { roundCommissionRatio } from './commission';

export interface WonOpportunity {
    readonly won_at: Date;
    readonly currency: Campaign['currency'];
    readonly value_cents: number;
}

const saoPauloDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

/**
 * Progress counts Opportunities won inside the period, in the Campaign's currency, without conversion.
 * Invoiced and paid amounts need Orders, which are not ported yet.
 * Campaigns never take part in the Commission calculation until the owner answers P1d (FR-39).
 */
export function calculateCampaignProgress(
    campaign: Pick<Campaign, 'start_date' | 'end_date' | 'currency' | 'target_cents'>,
    wins: readonly WonOpportunity[],
): CampaignProgress {
    const counted = wins.filter((win) => {
        if (win.currency !== campaign.currency) return false;
        const day = saoPauloDay.format(win.won_at);
        return day >= campaign.start_date && day <= campaign.end_date;
    });
    const achieved = counted.reduce((total, win) => total + BigInt(win.value_cents), BigInt(0));
    return {
        achieved_cents: Number(achieved),
        percent_bps: roundCommissionRatio(achieved * BigInt(10_000), BigInt(campaign.target_cents)),
        opportunity_count: counted.length,
    };
}
