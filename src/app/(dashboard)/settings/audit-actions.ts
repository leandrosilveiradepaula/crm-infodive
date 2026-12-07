'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { requirePermission } from '@/lib/server-authorization';
import { parseAuditQuery, parseAuditPage, type AuditLog, type AuditPage } from '../../../lib/audit-history';

export async function getAuditLogs(input?: unknown): Promise<AuditPage> {
    const { organizationId, userId } = await requirePermission('audit:view');
    const query = parseAuditQuery(input);
    const { data, error } = await createAdminClient().rpc('crm_read_audit_history', {
        p_org: organizationId, p_actor: userId, p_period: query.period, p_category: query.category,
        p_search: query.search, p_as_of: query.asOf ?? null,
        p_before_at: query.before?.at ?? null, p_before_id: query.before?.id ?? null,
    });
    if (error) throw new Error('Não foi possível consultar a auditoria.');
    const page = parseAuditPage(data, organizationId);
    if (query.asOf && page.asOf !== query.asOf) throw new Error('Consulta de auditoria não confirmada.');
    return page;
}

/** Legacy untrusted entry point remains fail-closed for stale clients. */
export async function createAuditLog(_log: Omit<AuditLog, 'id' | 'timestamp'>) {
    return { success: false, error: 'Forbidden: audit trail is server controlled' };
}
