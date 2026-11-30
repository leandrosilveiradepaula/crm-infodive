import type { createAdminClient } from '@/lib/supabase/admin';
import { commercialRpcError } from '@/lib/commercial-rpc-errors';

type AdminClient = ReturnType<typeof createAdminClient>;
type Scope = { organizationId: string; userId: string; entityType: 'deal' | 'account' | 'invoice'; entityId: string; path: string };

export async function reserveStorageUpload(db: AdminClient, scope: Scope): Promise<string> {
    const { data, error } = await db.rpc('crm_reserve_storage_upload', {
        p_org: scope.organizationId, p_actor: scope.userId, p_type: scope.entityType,
        p_entity: scope.entityId, p_path: scope.path,
    });
    if (error || data?.success !== true || typeof data.id !== 'string') {
        throw new Error(commercialRpcError(error, 'Não foi possível reservar o envio do arquivo.'));
    }
    return data.id;
}

/** A server response with a definite database rejection, NOT a timeout. */
export function confirmedStorageLinkRejection(error: { code?: string } | null | undefined): boolean {
    return !!error?.code && (error.code === 'P0001' || error.code === '42501' || error.code.startsWith('22') || error.code.startsWith('23'));
}

/** Called after a successful upload and a definite rejected relational link.
 * Never remove on an ambiguous transport failure. Failure to record the orphan
 * leaves the original durable reservation available for review.
 */
export async function queueRejectedStorageUpload(db: AdminClient, organizationId: string, userId: string, id: string): Promise<boolean> {
    try {
        const { data, error } = await db.rpc('crm_abandon_storage_upload', {
            p_org: organizationId, p_actor: userId, p_intent: id,
        });
        return !error && data?.success === true;
    } catch {
        return false;
    }
}
