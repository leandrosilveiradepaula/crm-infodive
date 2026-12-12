import { DEFAULT_ALERT_THRESHOLDS } from '../contracts/alert-thresholds';
import type { OpportunityRecord, OpportunityStage, OpportunityStageDefinition, OpportunityTotals } from '../contracts/opportunity';
import { CrmApiError } from '../contracts/api-rpc';
import { roundCommissionRatio } from './commission';

export const OPPORTUNITY_STAGES: readonly OpportunityStageDefinition[] = Object.freeze([
    { id: 'qualification', label: 'Qualificação', probability: 30 },
    { id: 'proposal', label: 'Proposta', probability: 50 },
    { id: 'negotiation', label: 'Negociação', probability: 75 },
    { id: 'won', label: 'Ganho', probability: 100 },
    { id: 'lost', label: 'Perdido', probability: 0 },
]);
export const OPEN_OPPORTUNITY_STAGES = ['qualification', 'proposal', 'negotiation'] as const;
export function isOpenOpportunity(stage: OpportunityStage): boolean {
    return (OPEN_OPPORTUNITY_STAGES as readonly string[]).includes(stage);
}
/** AD-18: closed stages are final. Winning and losing each have their own operation. */
const OPPORTUNITY_TRANSITIONS: Readonly<Record<OpportunityStage, readonly OpportunityStage[]>> = {
    qualification: ['proposal', 'negotiation', 'won', 'lost'],
    proposal: ['qualification', 'negotiation', 'won', 'lost'],
    negotiation: ['qualification', 'proposal', 'won', 'lost'],
    won: [],
    lost: [],
};
export function canTransitionOpportunity(from: OpportunityStage, to: OpportunityStage): boolean {
    return OPPORTUNITY_TRANSITIONS[from].includes(to);
}
export function opportunityProbability(stage: OpportunityStage): number {
    return OPPORTUNITY_STAGES.find((entry) => entry.id === stage)!.probability;
}
export function decimalInputToCents(value: string): number {
    if (!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(value)) throw new CrmApiError('CRM_VALIDATION');
    const [whole, fraction = ''] = value.replace(',', '.').split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(cents) || cents > 99_999_999_999_999) throw new CrmApiError('CRM_VALIDATION');
    return cents;
}
const saoPauloDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' });
export function businessMonth(instant: Date) {
    const parts = saoPauloDate.formatToParts(instant);
    return { year: Number(parts.find(part => part.type === 'year')!.value), month: Number(parts.find(part => part.type === 'month')!.value) };
}
type OpportunityPeriodDates = Pick<OpportunityRecord, 'stage' | 'won_at' | 'lost_at' | 'expected_close_date'>;
export function opportunityPeriodDate(deal: OpportunityPeriodDates): string | null {
    return deal.stage === 'won' ? deal.won_at : deal.stage === 'lost' ? deal.lost_at : deal.expected_close_date;
}
/** Date-only forecasts are calendar dates; real closing instants use the business timezone. */
export function opportunityQuarter(deal: OpportunityPeriodDates): string | null {
    return businessQuarter(opportunityPeriodDate(deal));
}
export function businessQuarter(date: string | null): string | null {
    if (!date) return null;
    let year: number;
    let month: number;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        year = Number(date.slice(0, 4)); month = Number(date.slice(5, 7));
    } else {
        const instant = new Date(date);
        if (!Number.isFinite(instant.getTime())) return null;
        ({ year, month } = businessMonth(instant));
    }
    return `${year}-Q${Math.ceil(month / 3)}`;
}
export function matchesOpportunityPeriod(deal: OpportunityPeriodDates, quarters: readonly string[]): boolean {
    return quarters.length === 0 || quarters.includes(opportunityQuarter(deal) ?? '');
}
export function opportunityStagnation(
    stage: OpportunityStage,
    changedAt: Date,
    now: Date,
    stagnationDays: number = DEFAULT_ALERT_THRESHOLDS.opportunity_stagnation_days,
) {
    const elapsed = Math.max(0, now.getTime() - changedAt.getTime());
    return { days_in_stage: Math.floor(elapsed / 86_400_000), is_stagnant: isOpenOpportunity(stage) && elapsed > stagnationDays * 86_400_000 };
}
/** Gross and probability-weighted sums per currency. */
export function totalOpportunities(deals: readonly Pick<OpportunityRecord, 'stage' | 'currency' | 'value_cents'>[]): OpportunityTotals[] {
    return (['BRL', 'USD'] as const).flatMap((currency) => {
        const rows = deals.filter((deal) => deal.currency === currency);
        if (rows.length === 0) return [];
        let total = BigInt(0);
        let weighted = BigInt(0);
        for (const row of rows) {
            total += BigInt(row.value_cents);
            weighted += BigInt(row.value_cents) * BigInt(opportunityProbability(row.stage));
        }
        return [{ currency, total_cents: Number(total), weighted_cents: roundCommissionRatio(weighted, BigInt(100)) }];
    });
}

/** What a clone keeps from its source. Evidência, Pedidos, Comissão and Propostas are never copied (FR-44). */
export interface ClonableOpportunity {
    title: string;
    company: string;
    account_id: string | null;
    description: string;
    value_cents: number;
    currency: 'BRL' | 'USD';
    expected_close_date: string | null;
    is_new_client: boolean;
}

/** FR-44 (13.10): the copy opens in the first stage, with the same Conta and the same Items. */
export function cloneOpportunityValues(source: ClonableOpportunity) {
    return {
        title: source.title, company: source.company, account_id: source.account_id, description: source.description,
        stage: 'qualification' as const, value_cents: source.value_cents, currency: source.currency,
        expected_close_date: source.expected_close_date, is_new_client: source.is_new_client,
    };
}
