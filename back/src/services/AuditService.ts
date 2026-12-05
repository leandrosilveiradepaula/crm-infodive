import { createAdminClient } from '../lib/supabase/admin';
import { requirePermission } from '../lib/server-authorization';
import { logOperationalError } from '../lib/operational-telemetry';

export interface AuditLog {
    id: string;
    user: string;
    action: string;
    details: string;
    category: 'auth' | 'system' | 'security' | 'lead' | 'deal';
    timestamp: string;
    ip: string;
}

export async function getAuditLogs(): Promise<AuditLog[]> {
    const { organizationId } = await requirePermission('audit:view');
    const supabase = createAdminClient();

    try {
        const { data, error } = await supabase
            .from('audit_logs')
            .select('*')
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        if (error) throw error;

        return (data || []).map((item) => ({
            id: item.id,
            user: item.user_name,
            action: item.action,
            details: item.details || '',
            category: item.category as AuditLog['category'],
            timestamp: item.created_at || '',
            ip: item.ip_address || '0.0.0.0',
        }));
    } catch (error) {
        logOperationalError('actions.audit.list', error);
        return [];
    }
}

/**
 * Deprecated untrusted entrypoint. A caller must never supply arbitrary
 * actor/action/IP entries in the security audit trail.
 * Real administrative requests write their own server-derived intent record.
 */
export async function createAuditLog(_log: Omit<AuditLog, 'id' | 'timestamp'>) {
    void _log;
    return { success: false, error: 'Forbidden: audit trail is server controlled' };
}
