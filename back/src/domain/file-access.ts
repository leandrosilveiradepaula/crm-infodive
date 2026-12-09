import {
    STORED_FILE_ENTITY_TYPES,
    type StoredFileEntityType,
} from '../contracts/stored-file';

export type FileActorRole = 'admin' | 'vendedor' | 'operacoes';

export interface FileActorContext {
    readonly userId: string;
    readonly organizationId: string;
    readonly role: FileActorRole;
}

export type FileAction = 'upload' | 'download' | 'delete';

export interface FileAuthorizationTarget {
    readonly organizationId?: string;
    readonly uploadedBy?: string;
}

export interface UploadedObjectVerification {
    readonly ok: boolean;
    readonly reason?: string;
}

const VALID_ROLES: ReadonlySet<string> = new Set<FileActorRole>(['admin', 'vendedor', 'operacoes']);
const VALID_ENTITY_TYPES: ReadonlySet<string> = new Set<string>(STORED_FILE_ENTITY_TYPES);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Regra mínima de permissão de arquivos da Story 3.7:
 * - Ator ativo da mesma Organização pode enviar (`upload`) e baixar (`download`);
 * - Excluir (`delete`) só o autor do upload (`uploadedBy === actor.userId`) ou `admin`.
 *
 * A História 4.3 substitui esta regra pela matriz única de permissões (FR-3 / AD-7).
 */
export function canPerformFileAction(
    actor: FileActorContext,
    action: FileAction,
    target?: FileAuthorizationTarget,
): boolean {
    if (!VALID_ROLES.has(actor.role)) {
        return false;
    }
    if (!UUID_RE.test(actor.organizationId) || !UUID_RE.test(actor.userId)) {
        return false;
    }
    if (target?.organizationId !== undefined && target.organizationId !== actor.organizationId) {
        return false;
    }
    if (action === 'upload' || action === 'download') {
        return true;
    }
    if (action === 'delete') {
        return actor.role === 'admin' || (typeof target?.uploadedBy === 'string' && target.uploadedBy === actor.userId);
    }
    return false;
}

export function sanitizeStoredFileName(rawName: string): string {
    const baseName = rawName.trim().split(/[/\\]/).pop() ?? '';
    const cleaned = baseName
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/\.{2,}/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 180);
    return /[a-zA-Z0-9]/.test(cleaned) ? cleaned : 'arquivo';
}

/**
 * Monta a chave do objeto no bucket sempre prefixada pela organization_id da sessão (AD-11).
 */
export function buildStoredFileObjectKey(params: {
    organizationId: string;
    entityType: StoredFileEntityType;
    entityId: string;
    fileId: string;
    fileName: string;
}): string {
    if (!UUID_RE.test(params.organizationId)) {
        throw new Error('organizationId inválido para geração de chave de arquivo.');
    }
    if (!VALID_ENTITY_TYPES.has(params.entityType)) {
        throw new Error('entityType inválido para geração de chave de arquivo.');
    }
    if (!UUID_RE.test(params.entityId)) {
        throw new Error('entityId inválido para geração de chave de arquivo.');
    }
    if (!UUID_RE.test(params.fileId)) {
        throw new Error('fileId inválido para geração de chave de arquivo.');
    }

    const safeFileName = sanitizeStoredFileName(params.fileName);
    return `${params.organizationId}/${params.entityType}/${params.entityId}/${params.fileId}-${safeFileName}`;
}

export function isObjectKeyInOrganization(objectKey: string, organizationId: string): boolean {
    if (!UUID_RE.test(organizationId)) {
        return false;
    }
    if (!objectKey.startsWith(`${organizationId}/`)) {
        return false;
    }
    if (objectKey.includes('\\') || objectKey.includes('..') || /[\u0000-\u001f]/.test(objectKey)) {
        return false;
    }
    const segments = objectKey.split('/');
    if (segments.length !== 4) {
        return false;
    }
    return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

export function normalizeContentType(rawContentType: string): string {
    const semiIndex = rawContentType.indexOf(';');
    const base = semiIndex === -1 ? rawContentType : rawContentType.slice(0, semiIndex);
    return base.trim().toLowerCase();
}

export function verifyUploadedObjectMetadata(
    expected: { readonly contentType: string; readonly sizeBytes: number },
    actual: { readonly contentType: string | null; readonly sizeBytes: number | null } | null,
): UploadedObjectVerification {
    if (!actual) {
        return { ok: false, reason: 'Objeto não encontrado no bucket para confirmação.' };
    }
    if (actual.sizeBytes === null || actual.sizeBytes !== expected.sizeBytes) {
        return {
            ok: false,
            reason: `Tamanho do objeto no bucket (${String(actual.sizeBytes)}) diverge do autorizado (${expected.sizeBytes}).`,
        };
    }
    const expectedType = normalizeContentType(expected.contentType);
    const actualType = actual.contentType ? normalizeContentType(actual.contentType) : '';
    if (!actualType || actualType !== expectedType) {
        return {
            ok: false,
            reason: `Tipo do objeto no bucket (${actualType || 'ausente'}) diverge do autorizado (${expectedType}).`,
        };
    }
    return { ok: true };
}
