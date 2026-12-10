import type { OpportunityStage } from '../contracts/opportunity';
import { commercialDate } from './activity-reminder';
import { isOpenOpportunity } from './opportunity';

export type OpportunityFollowUpEvent = 'created' | 'stage_changed';

/** FR-37. Titles of the first model offered for each trigger by the former automations screen;
 * priority and same-day due date were its defaults. */
const FOLLOW_UP_TITLES: Readonly<Record<OpportunityFollowUpEvent, string>> = {
    created: 'Primeiro contato',
    stage_changed: 'Revisar mudança de etapa',
};

/** The task owed to the owner after an event, or null for a closed opportunity. The key allows
 * one task per opportunity and stage, however many times the event happens. */
export function opportunityFollowUp(deal: { id: string; owner_id: string; stage: OpportunityStage }, event: OpportunityFollowUpEvent, now: Date) {
    if (!isOpenOpportunity(deal.stage)) return null;
    return {
        owner_id: deal.owner_id, deal_id: deal.id, title: FOLLOW_UP_TITLES[event],
        type: 'task' as const, priority: 'medium' as const, source: 'automation' as const,
        due_date: commercialDate(now), dedup_key: `deal:${deal.id}:stage:${deal.stage}`,
    };
}
