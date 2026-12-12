import type { QuoteItemImport, QuoteItemImportReport } from '@crm/back/contracts/quote-item-import';
import type { OpportunityItemMutation, OpportunityItemsSnapshot } from '@crm/back/contracts/opportunity-item';
import type { ClosingEvidenceCategory, CreateOpportunityInput, LoseOpportunityInput, OpportunityRecord, OpportunitySnapshot, OpportunityStageDefinition, UpdateOpportunityInput, WinOpportunityInput, WonOpportunity } from '@crm/back/contracts/opportunity';
import type { DocumentCategory, EntityDocument } from '@crm/back/contracts/document';
import type { PresignedDownloadGrant, PresignedUploadGrant, StoredFileRecord } from '@crm/back/contracts/stored-file';
import { callDomainApi, RpcClientError } from './rpc-client';

const endpoint = '/api/crm/pipeline';
export const getOpportunities = (filters: { search?: string; quarters?: string[] } = {}) =>
    callDomainApi<OpportunitySnapshot>(endpoint, 'getOpportunities', [filters]);
export const getOpportunityStages = () => callDomainApi<OpportunityStageDefinition[]>(endpoint, 'getOpportunityStages');
export const createOpportunity = (input: CreateOpportunityInput) => callDomainApi<OpportunityRecord>(endpoint, 'createOpportunity', [input]);
export const cloneOpportunity = (id: string) => callDomainApi<OpportunityRecord>(endpoint, 'cloneOpportunity', [id]);
export const updateOpportunity = (id: string, input: UpdateOpportunityInput) => callDomainApi<OpportunityRecord>(endpoint, 'updateOpportunity', [id, input]);
export const cancelSale = (id: string, input: { revision: number; reason: string }) =>
    callDomainApi<OpportunityRecord>(endpoint, 'cancelSale', [id, input]);
export const deleteOpportunity = (id: string, revision: number) => callDomainApi<{ id: string }>(endpoint, 'deleteOpportunity', [id, revision]);
export const loseOpportunity = (id: string, input: LoseOpportunityInput, idempotencyKey: string) =>
    callDomainApi<OpportunityRecord>(endpoint, 'loseOpportunity', [id, input], { idempotencyKey });
export const winOpportunity = (id: string, input: WinOpportunityInput, idempotencyKey: string) =>
    callDomainApi<WonOpportunity>(endpoint, 'winOpportunity', [id, input], { idempotencyKey });

/** Sends the file straight to the private bucket and returns the id the closing refers to. */
export async function uploadClosingEvidence(dealId: string, file: File, category: ClosingEvidenceCategory) {
    const grant = await callDomainApi<PresignedUploadGrant>(endpoint, 'requestClosingEvidenceUpload',
        [dealId, { file_name: file.name, content_type: file.type, size_bytes: file.size, category }]);
    const sent = await fetch(grant.upload_url, {
        method: grant.method,
        headers: { 'Content-Type': grant.required_headers['content-type'] },
        body: file,
    }).then(response => response.ok, () => false);
    if (!sent) throw new RpcClientError('CRM_INTERNAL', 'Não foi possível enviar o arquivo ao armazenamento. Tente novamente.');
    return callDomainApi<{ id: string }>(endpoint, 'confirmClosingEvidenceUpload', [dealId, grant.file.id]);
}

export const listOpportunityItems = (id: string) =>
    callDomainApi<OpportunityItemsSnapshot>(endpoint, 'listOpportunityItems', [id]);
export const mutateOpportunityItems = (id: string, change: OpportunityItemMutation) =>
    callDomainApi<OpportunityItemsSnapshot>(endpoint, 'mutateOpportunityItems', [id, change]);
export const importOpportunityItems = (id: string, input: QuoteItemImport) =>
    callDomainApi<QuoteItemImportReport>(endpoint, 'importOpportunityItems', [id, input]);

/** Arquivo do banco novo no formato da lista de documentos (DocumentsTab). Os anexos de Negócio não têm descrição. */
function toDealDocument(dealId: string, file: StoredFileRecord): EntityDocument {
    return {
        id: file.id,
        organization_id: file.organization_id,
        entity_type: 'deal',
        entity_id: dealId,
        created_by: file.uploaded_by,
        name: file.file_name,
        description: null,
        file_path: file.id,
        file_type: file.content_type,
        file_size: file.size_bytes,
        category: file.category as DocumentCategory,
        created_at: file.created_at,
        updated_at: file.updated_at,
    };
}

export async function listOpportunityDocuments(dealId: string): Promise<EntityDocument[]> {
    const files = await callDomainApi<StoredFileRecord[]>(endpoint, 'listOpportunityDocuments', [dealId]);
    return files.map((file) => toDealDocument(dealId, file));
}

export async function uploadOpportunityDocument(dealId: string, formData: FormData): Promise<EntityDocument> {
    const file = formData.get('file');
    if (!(file instanceof File)) throw new RpcClientError('CRM_VALIDATION', 'Nenhum arquivo selecionado.');
    const rawCategory = formData.get('category');
    const category = typeof rawCategory === 'string' && rawCategory.trim() ? rawCategory.trim() : 'outro';
    const grant = await callDomainApi<PresignedUploadGrant>(endpoint, 'requestOpportunityDocumentUpload',
        [dealId, { file_name: file.name, content_type: file.type, size_bytes: file.size, category }]);
    const sent = await fetch(grant.upload_url, {
        method: grant.method,
        headers: { 'Content-Type': grant.required_headers['content-type'] },
        body: file,
    }).then(response => response.ok, () => false);
    if (!sent) throw new RpcClientError('CRM_INTERNAL', 'Não foi possível enviar o arquivo ao armazenamento. Tente novamente.');
    const confirmed = await callDomainApi<StoredFileRecord>(endpoint, 'confirmOpportunityDocumentUpload', [dealId, grant.file.id]);
    return toDealDocument(dealId, confirmed);
}

export async function getOpportunityDocumentSignedUrl(fileId: string): Promise<string> {
    const grant = await callDomainApi<PresignedDownloadGrant>(endpoint, 'getOpportunityDocumentDownload', [fileId]);
    return grant.download_url;
}

export async function deleteOpportunityDocument(fileId: string): Promise<void> {
    await callDomainApi<StoredFileRecord>(endpoint, 'deleteOpportunityDocument', [fileId]);
}
