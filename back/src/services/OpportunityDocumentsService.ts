import { CrmApiError } from '../contracts/api-rpc';
import { opportunityDocumentUploadSchema } from '../contracts/opportunity-document';
import type { PresignedDownloadGrant, PresignedUploadGrant, StoredFileRecord } from '../contracts/stored-file';
import { withActor, type Actor } from '../db/actor';
import { canAccessPermission } from '../domain/permission-matrix';
import { findOpportunity } from '../repositories/opportunities-repository';
import { createS3StorageBucketRepository, type StorageBucketPort } from '../repositories/storage-bucket-repository';
import { createDatabaseStoredFilesStore, findStoredFileById, listActiveStoredFiles } from '../repositories/stored-files-repository';
import { createFileStorageService } from './FileStorageService';

/** Documentos da Oportunidade no banco novo. Vale em qualquer etapa (contrato e nota costumam chegar após o ganho). */
export function createOpportunityDocumentsService(deps: { runWithActor?: typeof withActor; bucket?: StorageBucketPort } = {}) {
    const run = deps.runWithActor ?? withActor;
    let bucket = deps.bucket;

    const loadDeal = (actor: Actor, dealId: string) => run(actor, (tx) => findOpportunity(tx, dealId));
    const store = createDatabaseStoredFilesStore(run);

    const files = () => createFileStorageService<Actor>({
        bucket: bucket ??= createS3StorageBucketRepository(),
        store,
        resolveParent: async (actor, entityType, entityId) => {
            if (entityType !== 'deal') return null;
            const deal = await loadDeal(actor, entityId);
            return deal ? { organizationId: deal.organization_id, ownerId: deal.owner_id, opportunityStatus: deal.stage } : null;
        },
    });

    async function requireReadableDeal(actor: Actor, dealId: string): Promise<void> {
        const deal = await loadDeal(actor, dealId);
        if (!deal) throw new CrmApiError('CRM_NOT_FOUND', 'Oportunidade não encontrada.');
        if (!canAccessPermission(actor, 'deals:read', { organizationId: deal.organization_id, ownerId: deal.owner_id })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
    }

    return {
        async list(actor: Actor, dealId: string): Promise<StoredFileRecord[]> {
            await requireReadableDeal(actor, dealId);
            return run(actor, (tx) => listActiveStoredFiles(tx, 'deal', dealId));
        },
        async requestUpload(actor: Actor, dealId: string, input: unknown): Promise<PresignedUploadGrant> {
            const parsed = opportunityDocumentUploadSchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
            return files().authorizeUpload(actor, { ...parsed.data, entity_type: 'deal', entity_id: dealId });
        },
        async confirmUpload(actor: Actor, dealId: string, fileId: string): Promise<StoredFileRecord> {
            return files().confirmUpload(actor, { file_id: fileId }, {
                authorize: (_actor, _action, found) => !found || (found.entity_type === 'deal' && found.entity_id === dealId),
            });
        },
        async downloadUrl(actor: Actor, fileId: string): Promise<PresignedDownloadGrant> {
            return files().authorizeDownload(actor, { file_id: fileId });
        },
        async remove(actor: Actor, fileId: string): Promise<StoredFileRecord> {
            const file = await run(actor, (tx) => findStoredFileById(tx, fileId));
            if (!file || file.entity_type !== 'deal') throw new CrmApiError('CRM_NOT_FOUND', 'Arquivo não encontrado.');
            const deal = await loadDeal(actor, file.entity_id);
            if (!deal || !canAccessPermission(actor, 'deals:edit', { organizationId: deal.organization_id, ownerId: deal.owner_id })) {
                throw new CrmApiError('CRM_FORBIDDEN');
            }
            // Quem edita o Negócio remove os documentos dele (regra do legado). files:delete é só de admin,
            // por isso a exclusão lógica usa o store direto, depois da checagem de deals:edit acima.
            const result = await store.softDeleteFile(actor, fileId, () => true);
            if (result.outcome === 'not_found') throw new CrmApiError('CRM_NOT_FOUND', 'Arquivo não encontrado.');
            if (result.outcome === 'forbidden') throw new CrmApiError('CRM_FORBIDDEN');
            return result.file;
        },
    };
}
