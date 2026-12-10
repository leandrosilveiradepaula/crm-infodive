import { CrmApiError } from '../contracts/api-rpc';
import type { Permission } from '../contracts/auth';
import { createCampaignArgsSchema, deleteCampaignArgsSchema, listCampaignsArgsSchema, updateCampaignArgsSchema,
    type CampaignList } from '../contracts/campaign';
import { withActor, type Actor } from '../db/actor';
import { calculateCampaignProgress } from '../domain/campaigns';
import { requireActorPermission } from '../lib/server-authorization';
import * as repository from '../repositories/campaigns-repository';
import { listWonOpportunities } from '../repositories/opportunities-repository';

export function createCampaignService(deps: { runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    function authorize(actor: Actor, permission: Permission) {
        requireActorPermission(actor, permission, { organizationId: actor.organizationId, hasLinks: false });
    }
    return {
        /**
         * The Admin follows the team total over every Campaign. A Seller sees active Campaigns and only their
         * own contribution: showing them the team total is an open owner decision.
         */
        async list(actor: Actor, ...args: unknown[]): Promise<CampaignList> {
            authorize(actor, 'campaigns:read');
            if (!listCampaignsArgsSchema.safeParse(args).success) throw new CrmApiError('CRM_VALIDATION');
            const isAdmin = actor.role === 'admin';
            return runWithActor(actor, async (tx) => {
                const campaigns = await repository.listCampaigns(tx, { activeOnly: !isAdmin });
                const wins = await listWonOpportunities(tx, { ownerId: isAdmin ? undefined : actor.userId });
                return {
                    scope: isAdmin ? 'team' : 'own',
                    campaigns: campaigns.map((campaign) => ({ ...campaign, progress: calculateCampaignProgress(campaign, wins) })),
                };
            });
        },
        async create(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'campaigns:create');
            const parsed = createCampaignArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.createCampaign(tx, parsed.data[0]));
        },
        async update(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'campaigns:edit');
            const parsed = updateCampaignArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.updateCampaign(tx, ...parsed.data));
        },
        async delete(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'campaigns:delete');
            const parsed = deleteCampaignArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.deleteCampaign(tx, ...parsed.data));
        },
    };
}
