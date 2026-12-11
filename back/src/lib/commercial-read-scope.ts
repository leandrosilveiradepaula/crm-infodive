import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthorizedSessionContext } from './auth-server';
import { isKnownRole, permissionScope } from '../domain/permission-matrix';
import { CrmApiError } from '../contracts/api-rpc';

export type CommercialReadScope = AuthorizedSessionContext & { viewAll: boolean };

/** Use the current trusted active profile, never a caller-supplied role. */
export async function readCommercialScope(db: SupabaseClient, ctx: AuthorizedSessionContext): Promise<CommercialReadScope> {
    const { data, error } = await db.from('profiles').select('role,status,organization_id')
        .eq('id',ctx.userId).eq('organization_id',ctx.organizationId).maybeSingle();
    if (error || !data || data.status !== 'active' || data.organization_id !== ctx.organizationId ||
        !isKnownRole(data.role)) {
        throw new CrmApiError('CRM_FORBIDDEN', 'Perfil comercial indisponível.');
    }
    return { ...ctx, viewAll: permissionScope(data.role, 'orders:read') === 'all' };
}

/** A PostgREST cap can be smaller than the requested limit. Never present a
 * silently truncated commercial list as a complete total. */
export function requireCompleteCommercialRows<T>(data: T[] | null, count: number | null, error: unknown): T[] {
    if (error || !Array.isArray(data) || count !== data.length || data.length > 1000) {
        throw new Error('Consulta comercial indisponível ou acima do limite. Não foi possível confirmar a lista completa.');
    }
    return data;
}
