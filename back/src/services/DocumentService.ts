import { getAdminDb, type AdminDb } from '../lib/supabase/context';
import { requireActiveRoleForPermission } from '../lib/server-authorization';
import { roleAllowsPermission } from '../contracts/permission-matrix';
import type { EntityDocument, DocumentCategory, EntityType } from '../contracts/document';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { reserveStorageUpload, confirmedStorageLinkRejection, queueRejectedStorageUpload } from '../lib/storage-upload-intent';
import { logOperationalError } from '../lib/operational-telemetry';

const BUCKET = 'documents';
const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const ALLOWED_MIME_TYPES = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'text/csv',
];

/** Maps entity types to their parent table for ownership validation */
const ENTITY_TABLE_MAP = {
    deal: 'deals',
    account: 'accounts',
    contact: 'account_contacts',
} as const satisfies Record<EntityType, 'deals' | 'accounts' | 'account_contacts'>;

export class DocumentService {
    /**
     * Validate that the entity belongs to the organization.
     * Required because the documents table uses polymorphic references (no FK).
     */
    private static async validateEntityOwnership(
        supabase: AdminDb,
        organizationId: string,
        entityType: EntityType,
        entityId: string
    ): Promise<void> {
        const table = ENTITY_TABLE_MAP[entityType];
        if (!table) throw new Error('Tipo de entidade inválido.');

        const { data } = await supabase
            .from(table as 'deals')
            .select('id')
            .eq('id', entityId)
            .eq('organization_id', organizationId)
            .single();

        if (!data) throw new Error('Entidade não encontrada ou acesso negado.');
    }

    private static async validateWriter(
        supabase: AdminDb,
        userId: string,
        organizationId: string,
        entityType: EntityType,
        entityId: string
    ) {
        const role = await requireActiveRoleForPermission(
            supabase,
            userId,
            organizationId,
            'documents:write',
            'Operação não autorizada.'
        );
        await this.validateEntityOwnership(supabase, organizationId, entityType, entityId);
        if (entityType === 'deal' && !roleAllowsPermission(role, 'deals:view_all')) {
            const { data: deal, error: dealError } = await supabase
                .from('deals')
                .select('id')
                .eq('id', entityId)
                .eq('organization_id', organizationId)
                .eq('owner_id', userId)
                .maybeSingle();
            if (dealError || !deal) throw new Error('Oportunidade não encontrada ou acesso negado.');
        }
    }

    private static validPath(organizationId: string, entityType: string, entityId: string, path: unknown): path is string {
        if (typeof path !== 'string' || !Object.hasOwn(ENTITY_TABLE_MAP, entityType) || path.includes('\\')) return false;
        const parts = path.split('/');
        return parts.length === 4 && parts[0] === organizationId && parts[1] === entityType && parts[2] === entityId &&
            !!parts[3] && parts[3] !== '.' && parts[3] !== '..';
    }

    /**
     * List all documents for an entity, scoped to the organization.
     */
    static async getDocuments(
        userId: string,
        organizationId: string,
        entityType: EntityType,
        entityId: string
    ): Promise<EntityDocument[]> {
        const supabase = getAdminDb();

        await this.validateEntityOwnership(supabase, organizationId, entityType, entityId);
        if (entityType === 'account') {
            // Query 1: Account documents
            const { data: accDocs, error: accountDocsError } = await supabase
                .from('documents')
                .select('*')
                .eq('organization_id', organizationId)
                .eq('entity_type', 'account')
                .eq('entity_id', entityId);

            if (accountDocsError) throw new Error('Não foi possível carregar os documentos da conta.');
            // Query 2: Deals for this account
            const { data: deals, error: dealsError } = await supabase
                .from('deals')
                .select('id, title')
                .eq('account_id', entityId)
                .eq('organization_id', organizationId);
            
            if (dealsError) throw new Error('Não foi possível carregar as oportunidades vinculadas.');
            let dealDocs: EntityDocument[] = [];
            const dealIds = deals ? deals.map(d => d.id) : [];
            const dealMap = new Map((deals || []).map(d => [d.id, d.title]));

            // Query 3: Documents for these deals
            if (dealIds.length > 0) {
                const { data: dDocs, error: dealDocsError } = await supabase
                    .from('documents')
                    .select('*')
                    .eq('organization_id', organizationId)
                    .eq('entity_type', 'deal')
                    .in('entity_id', dealIds);
                if (dealDocsError) throw new Error('Não foi possível carregar os documentos das oportunidades.');
                if (dDocs) dealDocs = dDocs as EntityDocument[];
            }
            
            // Merge and sort desc
            const allDocs = [...(accDocs || []), ...dealDocs].sort((a, b) => 
                new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            ) as EntityDocument[];

            return allDocs.map(doc => ({
                ...doc,
                source_name: doc.entity_type === 'deal' ? `Oportunidade: ${dealMap.get(doc.entity_id) || 'Desconhecida'}` : 'Vínculo: Cadastro'
            }));
            
        } else {
            // Standard fetch for other entities (deals, contacts)
            const { data, error } = await supabase
                .from('documents')
                .select('*')
                .eq('organization_id', organizationId)
                .eq('entity_type', entityType)
                .eq('entity_id', entityId)
                .order('created_at', { ascending: false });

            if (error) {
                throw new Error('Não foi possível carregar os documentos.');
            }

            return (data ?? []) as EntityDocument[];
        }
    }

    /**
     * Upload a file to Storage and save metadata in the documents table.
     */
    static async uploadDocument(
        userId: string,
        organizationId: string,
        entityType: EntityType,
        entityId: string,
        file: {
            name: string;
            type: string;
            size: number;
            arrayBuffer: ArrayBuffer;
        },
        meta: {
            category?: DocumentCategory;
            description?: string;
        }
    ): Promise<EntityDocument> {
        // --- Validation ---
        if (!ALLOWED_MIME_TYPES.includes(file.type) && !(meta.category === 'nf' && ['application/xml', 'text/xml'].includes(file.type))) {
            throw new Error('Tipo de arquivo não permitido.');
        }
        if (!file.name.trim() || !Number.isSafeInteger(file.size) || file.size <= 0 || file.arrayBuffer.byteLength !== file.size) throw new Error('Arquivo inválido ou vazio.');
        if (file.size > MAX_SIZE_BYTES) {
            throw new Error(`Arquivo muito grande. Máximo permitido: 25 MB`);
        }

        const supabase = getAdminDb();

        // Verify current role and owner before any Storage write.
        await this.validateWriter(supabase, userId, organizationId, entityType, entityId);

        // Unique path: documents/{orgId}/{entityType}/{entityId}/{uuid}-{name}
        const uuid = crypto.randomUUID();
        const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const filePath = `${organizationId}/${entityType}/${entityId}/${uuid}-${safeFileName.slice(0, 240)}`;
        if (entityType !== 'account' && entityType !== 'deal') throw new Error('Vínculo do documento requer revisão.');
        const intent = await reserveStorageUpload(supabase, { organizationId, userId, entityType, entityId, path: filePath });

        // --- Upload to Storage ---
        const { error: storageError } = await supabase.storage
            .from(BUCKET)
            .upload(filePath, file.arrayBuffer, {
                contentType: file.type,
                upsert: false,
            });

        if (storageError) {
            logOperationalError('service.document.storage_upload', storageError);
            throw new Error('Não foi possível enviar o documento.');
        }

        // The metadata write holds the same parent lock as deletion.
        const { data, error: dbError } = await supabase.rpc('crm_attach_document', {
            p_org: organizationId, p_actor: userId, p_type: entityType, p_entity: entityId,
            p_doc: { name:file.name, description:meta.description ?? null, file_path:filePath,
                file_type:file.type, file_size:file.size, category:meta.category ?? 'outro' },
        });

        if (dbError || !data?.id) {
            // A definitive database rejection enters the durable cleanup queue.
            // Ambiguous failures remain reserved and are never purged automatically.
            if (confirmedStorageLinkRejection(dbError)) {
                await queueRejectedStorageUpload(supabase, organizationId, userId, intent);
            }
            logOperationalError('service.document.metadata_insert', dbError);
            throw new Error('Documento não confirmado. Recarregue a lista antes de repetir o envio.');
        }

        return data as unknown as EntityDocument;
    }

    /**
     * Generate a short-lived signed URL (5 min) for a document.
     */
    static async getSignedUrl(
        userId: string,
        organizationId: string,
        documentId: string
    ): Promise<string> {
        const supabase = getAdminDb();

        // Validate ownership
        const { data: doc, error: docError } = await supabase
            .from('documents')
            .select('file_path,entity_type,entity_id')
            .eq('id', documentId)
            .eq('organization_id', organizationId)
            .single();

        if (docError || !doc) {
            throw new Error('Documento não encontrado ou acesso negado.');
        }

        if (!doc.entity_type || !doc.entity_id || !doc.file_path || !this.validPath(organizationId, doc.entity_type, doc.entity_id, doc.file_path)) {
            throw new Error('Vínculo do arquivo inválido.');
        }
        await this.validateEntityOwnership(supabase, organizationId, doc.entity_type as EntityType, doc.entity_id);
        const { data, error } = await supabase.storage
            .from(BUCKET)
            .createSignedUrl(doc.file_path, 300);

        if (error || !data?.signedUrl) {
            throw new Error('Não foi possível gerar o link do documento.');
        }

        return data.signedUrl;
    }

    /** Detach metadata first, with a durable receipt for physical cleanup. */
    static async deleteDocument(userId: string, organizationId: string, documentId: string): Promise<{ success: true; cleanupPending: boolean }> {
        const supabase = getAdminDb();
        const { data: detached, error } = await supabase.rpc('crm_detach_document_atomic', {
            p_org: organizationId, p_actor: userId, p_doc: documentId,
        });
        if (error || detached?.success !== true || typeof detached.file_path !== 'string' ||
            !detached.file_path.startsWith(organizationId + '/')) {
            throw new Error(commercialRpcError(error, 'Exclusão do documento não confirmada.'));
        }
        if (detached.removed === true) return { success: true, cleanupPending: false };
        try {
            const { error: storageError } = await supabase.storage.from(BUCKET).remove([detached.file_path]);
            if (storageError) return { success: true, cleanupPending: true };
            const { data: ack, error: ackError } = await supabase.rpc('crm_ack_document_cleanup', {
                p_org: organizationId, p_actor: userId, p_doc: documentId, p_path: detached.file_path,
            });
            return { success: true, cleanupPending: !!ackError || ack?.success !== true };
        } catch {
            return { success: true, cleanupPending: true };
        }
    }
}
