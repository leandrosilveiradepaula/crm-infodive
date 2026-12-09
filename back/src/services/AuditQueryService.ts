import { CrmApiError } from '../contracts/api-rpc';
import { auditQueryInputSchema, auditQueryResultSchema, auditFilterOptionsSchema } from '../contracts/audit-query';
import { withActor, type Actor } from '../db/actor';
import { requireActorPermission } from '../lib/server-authorization';
import { queryAuditEvents, queryAuditFilterOptions } from '../repositories/audit-query-repository';

export function createAuditQueryService(deps: {
    runWithActor?: typeof withActor;
    query?: typeof queryAuditEvents;
    options?: typeof queryAuditFilterOptions;
} = {}) {
    const runWithActor = deps.runWithActor ?? withActor;

    function authorize(actor: Actor) {
        requireActorPermission(actor, 'audit:view', { organizationId: actor.organizationId });
    }

    return {
        async list(actor: Actor, input: unknown) {
            authorize(actor);
            const parsed = auditQueryInputSchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
            return runWithActor(actor, async (tx) => auditQueryResultSchema.parse(
                await (deps.query ?? queryAuditEvents)(tx, parsed.data)));
        },
        async filters(actor: Actor) {
            authorize(actor);
            return runWithActor(actor, async (tx) => auditFilterOptionsSchema.parse(
                await (deps.options ?? queryAuditFilterOptions)(tx)));
        },
    };
}
