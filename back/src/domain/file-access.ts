import {
    STORED_FILE_ENTITY_TYPES,
    type StoredFileEntityType,
} from '../contracts/stored-file';
import type { Permission, Role } from '../contracts/auth';
import { canAccessPermission, isKnownRole, roleAllowsPermission, type PermissionTarget } from './permission-matrix';

export type FileActorRole = Role;

export interface FileActorContext {
    readonly userId: string;
    readonly organizationId: string;
    readonly role: FileActorRole;
}

export type FileAction = 'upload' | 'download' | 'delete';

export interface FileAuthorizationTarget {
    readonly organizationId?: string;
    readonly entityType?: StoredFileEntityType;
    readonly parent?: PermissionTarget;
}

export interface UploadedObjectVerification {
    readonly ok: boolean;
    readonly reason?: string;
}

const VALID_ENTITY_TYPES: ReadonlySet<string> = new Set<string>(STORED_FILE_ENTITY_TYPES);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FILE_PERMISSIONS: Readonly<Record<StoredFileEntityType, { upload: Permission; download: Permission }>> = {
    account: { upload: 'clients:edit', download: 'clients:read' },
    deal: { upload: 'deals:edit', download: 'deals:read' },
    proposal: { upload: 'proposals:edit', download: 'proposals:read' },
    sales_order: { upload: 'orders:edit', download: 'orders:read' },
    organization: { upload: 'settings:manage_organization', download: 'settings:manage_organization' },
};

/** Files inherit the parent permission. Uploader identity never proves ownership. */
export function canPerformFileAction(
    actor: FileActorContext,
    action: FileAction,
    target?: FileAuthorizationTarget,
): boolean {
    if (!isKnownRole(actor.role)) {
        return false;
    }
    if (!UUID_RE.test(actor.organizationId) || !UUID_RE.test(actor.userId)) {
        return false;
    }
    if (target?.organizationId !== undefined && target.organizationId !== actor.organizationId) {
        return false;
    }
    if (action === 'delete') {
        return roleAllowsPermission(actor.role, 'files:delete');
    }
    if (action === 'upload' || action === 'download') {
        // Preliminary check before reading file metadata; no URL is issued here.
        if (!target?.entityType) return Object.values(FILE_PERMISSIONS).some((entry) => roleAllowsPermission(actor.role, entry[action]));
        const permission = FILE_PERMISSIONS[target.entityType][action];
        return canAccessPermission(actor, permission, target.parent ?? { organizationId: actor.organizationId });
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
