import type { Actor } from '../db/actor';
import { auditQueryArgsSchema, auditOptionsArgsSchema } from '../contracts/audit-query';
import { requireRequestActor } from '../lib/request-actor';
import { createAuditQueryService } from '../services/AuditQueryService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createAuditApi(deps: {
    requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createAuditQueryService>;
} = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createAuditQueryService();
    return createDomainRpcHandler('audit', {
        listEvents: declareRpcOperation({ kind: 'read', schema: auditQueryArgsSchema,
            handler: async (input) => service.list(await requestActor(), input) }),
        filterOptions: declareRpcOperation({ kind: 'read', schema: auditOptionsArgsSchema,
            handler: async () => service.filters(await requestActor()) }),
    });
}

export const handleAuditApi = createAuditApi();
