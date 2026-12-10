import type { OpportunityRecord, OpportunityStage, OpportunityStageDefinition } from '../contracts/opportunity';
import { CrmApiError } from '../contracts/api-rpc';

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
type OpportunityPeriodDates = Pick<OpportunityRecord, 'stage' | 'won_at' | 'lost_at' | 'expected_close_date'>;
/** Date-only forecasts are calendar dates; real closing instants use the business timezone. */
export function opportunityQuarter(deal: OpportunityPeriodDates): string | null {
    const date = deal.stage === 'won' ? deal.won_at : deal.stage === 'lost' ? deal.lost_at : deal.expected_close_date;
    if (!date) return null;
    let year: number;
    let month: number;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        year = Number(date.slice(0, 4)); month = Number(date.slice(5, 7));
    } else {
        const instant = new Date(date);
        if (!Number.isFinite(instant.getTime())) return null;
        const parts = saoPauloDate.formatToParts(instant);
        year = Number(parts.find((part) => part.type === 'year')!.value);
        month = Number(parts.find((part) => part.type === 'month')!.value);
    }
    return `${year}-Q${Math.ceil(month / 3)}`;
}
export function matchesOpportunityPeriod(deal: OpportunityPeriodDates, quarters: readonly string[]): boolean {
    return quarters.length === 0 || quarters.includes(opportunityQuarter(deal) ?? '');
}
export function opportunityStagnation(stage: OpportunityStage, changedAt: Date, now: Date) {
    const elapsed = Math.max(0, now.getTime() - changedAt.getTime());
    return { days_in_stage: Math.floor(elapsed / 86_400_000), is_stagnant: isOpenOpportunity(stage) && elapsed > 14 * 86_400_000 };
}
