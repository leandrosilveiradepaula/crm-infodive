import { CrmApiError } from '../contracts/api-rpc';
import type { Permission } from '../contracts/auth';
import { commissionRulesCreateArgsSchema, commissionRulesDeleteArgsSchema, commissionRulesListArgsSchema,
    commissionRulesUpdateArgsSchema } from '../contracts/commission-rules';
import { withActor, type Actor } from '../db/actor';
import { hasDatabaseErrorCode } from '../lib/database-error';
import { requireActorPermission } from '../lib/server-authorization';
import * as repository from '../repositories/commission-rules-repository';

export function createCommissionRulesService(deps: { runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    function authorize(actor: Actor, permission: Permission) {
        // Rules have no dependent records: paid commissions will keep snapshots (Story 9.3).
        requireActorPermission(actor, permission, { organizationId: actor.organizationId, hasLinks: false });
    }
    return {
        async list(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'commission_rules:read');
            const parsed = commissionRulesListArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.listCommissionRules(tx, parsed.data[0].seller_id));
        },
        async create(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'commission_rules:create');
            const parsed = commissionRulesCreateArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            try { return await runWithActor(actor, (tx) => repository.createCommissionRule(tx, parsed.data[0])); }
            catch (error) {
                if (hasDatabaseErrorCode(error, '23505')) throw new CrmApiError('CRM_CONFLICT', 'Já existe uma regra para esta combinação.');
                throw error;
            }
        },
        async update(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'commission_rules:edit');
            const parsed = commissionRulesUpdateArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.updateCommissionRule(tx, ...parsed.data));
        },
        async delete(actor: Actor, ...args: unknown[]) {
            authorize(actor, 'commission_rules:delete');
            const parsed = commissionRulesDeleteArgsSchema.safeParse(args);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return runWithActor(actor, (tx) => repository.deleteCommissionRule(tx, ...parsed.data));
        },
    };
}
