import { CrmApiError } from '../contracts/api-rpc';
import { ActorUnavailableError, withActor, type Actor } from '../db/actor';
import { requireActorPermission } from '../lib/server-authorization';
import * as opportunityRepository from '../repositories/opportunities-repository';
import { listItems } from '../repositories/opportunity-items-repository';
import { findProfileById } from '../repositories/profiles-repository';

export interface AcceptanceTermSources {
    dealTitle: string;
    customerName: string;
    items: Array<{ name: string; quantity: number }>;
    technicalLeadName: string;
}

export function createAcceptanceTermService(deps: { runWithActor?: typeof withActor } = {}) {
    const runWithActor: typeof withActor = (actor, work) => (deps.runWithActor ?? withActor)(actor, work);

    return {
        /** What the term says about the Opportunity, read from the server. */
        async load(actor: Actor, dealId: string): Promise<AcceptanceTermSources> {
            try {
                return await runWithActor(actor, async (tx) => {
                    const deal = await opportunityRepository.findOpportunity(tx, dealId);
                    if (!deal) throw new CrmApiError('CRM_NOT_FOUND');
                    requireActorPermission(actor, 'delivery:read', { organizationId: deal.organization_id, ownerId: deal.owner_id });
                    const items = await listItems(tx, dealId);
                    const user = await findProfileById(tx, actor.userId);
                    return {
                        dealTitle: deal.title, customerName: deal.company || 'Cliente',
                        items: items.map(item => ({ name: item.name, quantity: item.quantity })),
                        technicalLeadName: user?.email ?? 'Técnico Responsável',
                    };
                });
            } catch (error) {
                if (error instanceof ActorUnavailableError) throw new CrmApiError('CRM_UNAUTHENTICATED');
                throw error;
            }
        },
    };
}
