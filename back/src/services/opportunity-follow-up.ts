import { CrmApiError } from '../contracts/api-rpc';
import type { ActorTransaction } from '../db/actor';
import type { OpportunityRow } from '../db/schema';
import { opportunityFollowUp, type OpportunityFollowUpEvent } from '../domain/opportunity-follow-up';
import * as repository from '../repositories/activity-repository';
import { auditActivity } from './ActivityService';

/** Runs in the caller's transaction: the opportunity and its task are saved together or not at all. */
export async function createOpportunityFollowUp(tx: ActorTransaction,
    deal: Pick<OpportunityRow, 'id' | 'owner_id' | 'stage'>, event: OpportunityFollowUpEvent, now: Date) {
    const followUp = opportunityFollowUp(deal, event, now);
    if (!followUp) return;
    const created = await repository.insertFollowUpActivity(tx, followUp);
    if (created) await auditActivity(tx, 'activity.created', null, created, created.id);
}

/** Deleting an opportunity takes its untouched automatic tasks with it; any other activity blocks. */
export async function releaseOpportunityActivities(tx: ActorTransaction, dealId: string) {
    for (const removed of await repository.deleteUntouchedFollowUps(tx, dealId)) {
        await auditActivity(tx, 'activity.deleted', removed, null, removed.id);
    }
    const blocking = await repository.dealActivityTitles(tx, dealId);
    if (blocking.length === 0) return;
    const names = blocking.slice(0, 3).map(({ title }) => `"${title}"`).join(', ');
    const rest = blocking.length > 3 ? ` e mais ${blocking.length - 3}` : '';
    throw new CrmApiError('CRM_CONFLICT', `Não é possível excluir: a Oportunidade tem Atividades registradas (${names}${rest}). Exclua essas Atividades antes.`);
}
