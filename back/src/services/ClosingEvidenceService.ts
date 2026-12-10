import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import { closingEvidenceUploadSchema } from '../contracts/opportunity';
import type { PresignedUploadGrant } from '../contracts/stored-file';
import { withActor, type Actor } from '../db/actor';
import { isOpenOpportunity } from '../domain/opportunity';
import { permissionScope } from '../domain/permission-matrix';
import { findOpportunity } from '../repositories/opportunities-repository';
import { createS3StorageBucketRepository, type StorageBucketPort } from '../repositories/storage-bucket-repository';
import { createDatabaseStoredFilesStore } from '../repositories/stored-files-repository';
import { createFileStorageService } from './FileStorageService';

/** Upload of the closing evidence to the private bucket, only for an open Opportunity the actor may edit. */
export function createClosingEvidenceService(deps: { runWithActor?: typeof withActor; bucket?: StorageBucketPort } = {}) {
    const run = deps.runWithActor ?? withActor;
    let bucket = deps.bucket;
    const files = () => createFileStorageService<Actor>({
        bucket: bucket ??= createS3StorageBucketRepository(),
        store: createDatabaseStoredFilesStore(run),
        resolveParent: async (actor, entityType, entityId) => {
            if (entityType !== 'deal') return null;
            const deal = await run(actor, tx => findOpportunity(tx, entityId));
            return deal && isOpenOpportunity(deal.stage)
                ? { organizationId: deal.organization_id, ownerId: deal.owner_id, opportunityStatus: deal.stage }
                : null;
        },
    });
    function requireEditor(actor: Actor, dealId: string) {
        if (!permissionScope(actor.role, 'deals:edit')) throw new CrmApiError('CRM_FORBIDDEN');
        if (!z.uuid().safeParse(dealId).success) throw new CrmApiError('CRM_VALIDATION');
    }
    return {
        async requestUpload(actor: Actor, dealId: string, input: unknown): Promise<PresignedUploadGrant> {
            requireEditor(actor, dealId);
            const parsed = closingEvidenceUploadSchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
            return files().authorizeUpload(actor, { ...parsed.data, entity_type: 'deal', entity_id: dealId });
        },
        async confirmUpload(actor: Actor, dealId: string, fileId: string): Promise<{ id: string }> {
            requireEditor(actor, dealId);
            const file = await files().confirmUpload(actor, { file_id: fileId }, {
                authorize: (_actor, _action, found) => !found || (found.entity_type === 'deal' && found.entity_id === dealId),
            });
            return { id: file.id };
        },
    };
}
