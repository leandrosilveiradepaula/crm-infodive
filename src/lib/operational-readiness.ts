import type { AuthorizedSessionContext } from './auth-server';
import { createAdminClient } from './supabase/admin';
import { parsePipelineOrderReceipt } from '../contracts/pipeline-order';

type Check = 'ok' | 'unavailable';
export type OperationalReadiness = {
    status: 'ready' | 'unavailable';
    checks: { database: Check; pipeline: Check };
};

/** Read-only scoped probes against the actual database and versioned RPC.
 * Caller must freshly authorize audit:view. No external calls or records returned.
 * Abort the database probes within a bounded window; auth itself has its existing
 * fail-closed behavior and is not included in the probe timeout. */
export async function readOperationalReadiness(ctx: AuthorizedSessionContext): Promise<OperationalReadiness> {
    const unavailable: OperationalReadiness = { status: 'unavailable', checks: { database: 'unavailable', pipeline: 'unavailable' } };
    try {
        const db = createAdminClient();
        const signal = AbortSignal.timeout(4000);
        const [database, pipeline] = await Promise.all([
            (async (): Promise<Check> => {
                try {
                    const { data, error } = await db.from('deals').select('id,organization_id')
                        .eq('organization_id', ctx.organizationId).limit(1).abortSignal(signal);
                    return !error && Array.isArray(data) && data.length <= 1 && data.every(row =>
                        typeof row?.id === 'string' && row.organization_id === ctx.organizationId) ? 'ok' : 'unavailable';
                } catch { return 'unavailable'; }
            })(),
            (async (): Promise<Check> => {
                try {
                    const { data, error } = await db.rpc('crm_read_pipeline_order', {
                        p_org: ctx.organizationId, p_actor: ctx.userId,
                    }).abortSignal(signal);
                    if (error || !parsePipelineOrderReceipt(data).canManage) return 'unavailable';
                    return 'ok';
                } catch { return 'unavailable'; }
            })(),
        ]);
        return { status: database === 'ok' && pipeline === 'ok' ? 'ready' : 'unavailable', checks: { database, pipeline } };
    } catch { return unavailable; }
}
