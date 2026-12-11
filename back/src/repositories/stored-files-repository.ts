import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { storedFileSchema, type StoredFileEntityType, type StoredFileRecord } from '../contracts/stored-file';
import type { Actor, ActorTransaction } from '../db/actor';
import { storedFiles, type StoredFileRow } from '../db/schema';
import type {
    SoftDeleteResult,
    StoredFileCreateInput,
    StoredFilesStorePort,
} from '../services/FileStorageService';
import { appendAuditEvent } from './audit-events-repository';

function toIsoTimestamp(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function serializeStoredFile(row: StoredFileRow): StoredFileRecord {
    return storedFileSchema.parse({
        id: row.id,
        organization_id: row.organization_id,
        uploaded_by: row.uploaded_by,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        category: row.category,
        file_name: row.file_name,
        object_key: row.object_key,
        content_type: row.content_type,
        size_bytes: row.size_bytes,
        status: row.status,
        deleted_at: row.deleted_at ? toIsoTimestamp(row.deleted_at) : null,
        deleted_by: row.deleted_by ?? null,
        created_at: toIsoTimestamp(row.created_at),
        updated_at: toIsoTimestamp(row.updated_at),
    });
}

/**
 * Grava metadados iniciais (`pending`) e o evento de auditoria na mesma transação do ator (AD-11 / AD-17).
 * Nunca abre transação nem aceita organization_id/user_id vindos do cliente.
 */
export async function insertPendingStoredFile(
    tx: ActorTransaction,
    input: StoredFileCreateInput,
): Promise<StoredFileRecord> {
    const id = z.uuid().parse(input.id);
    const entityId = z.uuid().parse(input.entityId);

    // Colunas explícitas preservam os grants por coluna de crm_app:
    // organization_id e uploaded_by vêm sempre dos DEFAULTs de current_setting.
    const result = await tx.execute<StoredFileRow>(sql`
        INSERT INTO ${storedFiles} (
            id, entity_type, entity_id, category, file_name, object_key, content_type, size_bytes, status
        )
        VALUES (
            ${id}::uuid,
            ${input.entityType},
            ${entityId}::uuid,
            ${input.category},
            ${input.fileName},
            ${input.objectKey},
            ${input.contentType},
            ${input.sizeBytes},
            'pending'
        )
        RETURNING *
    `);

    const [row] = result.rows;
    const record = serializeStoredFile(row);

    await appendAuditEvent(tx, {
        action: 'file.upload_authorized',
        entity: 'stored_files',
        entity_id: record.id,
        before: null,
        after: {
            entity_type: record.entity_type,
            entity_id: record.entity_id,
            category: record.category,
            content_type: record.content_type,
            size_bytes: record.size_bytes,
            status: record.status,
        },
    });

    return record;
}

export async function findStoredFileById(
    tx: ActorTransaction,
    fileId: string,
): Promise<StoredFileRecord | null> {
    const id = z.uuid().parse(fileId);
    const [row] = await tx.select().from(storedFiles).where(eq(storedFiles.id, id));
    return row ? serializeStoredFile(row) : null;
}

export async function activatePendingStoredFile(
    tx: ActorTransaction,
    fileId: string,
): Promise<StoredFileRecord | null> {
    const id = z.uuid().parse(fileId);

    const result = await tx.execute<StoredFileRow>(sql`
        UPDATE ${storedFiles}
        SET status = 'active', updated_at = now()
        WHERE id = ${id}::uuid
          AND status = 'pending'
        RETURNING *
    `);

    const [row] = result.rows;
    if (!row) {
        return null;
    }

    const record = serializeStoredFile(row);
    await appendAuditEvent(tx, {
        action: 'file.confirmed',
        entity: 'stored_files',
        entity_id: record.id,
        before: { status: 'pending' },
        after: {
            status: record.status,
            content_type: record.content_type,
            size_bytes: record.size_bytes,
        },
    });

    return record;
}

export async function softDeleteStoredFile(
    tx: ActorTransaction,
    fileId: string,
    canDelete: (file: StoredFileRecord) => boolean | Promise<boolean>,
): Promise<SoftDeleteResult> {
    const id = z.uuid().parse(fileId);

    const [existingRow] = await tx
        .select()
        .from(storedFiles)
        .where(eq(storedFiles.id, id))
        .for('update');

    if (!existingRow || existingRow.status === 'deleted') {
        return { outcome: 'not_found' };
    }

    const existing = serializeStoredFile(existingRow);
    const allowed = await canDelete(existing);
    if (!allowed) {
        return { outcome: 'forbidden' };
    }

    const result = await tx.execute<StoredFileRow>(sql`
        UPDATE ${storedFiles}
        SET status = 'deleted',
            deleted_at = now(),
            deleted_by = NULLIF(current_setting('app.user_id', true), '')::uuid,
            updated_at = now()
        WHERE id = ${id}::uuid
          AND status <> 'deleted'
        RETURNING *
    `);

    const [updatedRow] = result.rows;
    if (!updatedRow) {
        return { outcome: 'not_found' };
    }

    const updated = serializeStoredFile(updatedRow);
    await appendAuditEvent(tx, {
        action: 'file.deleted',
        entity: 'stored_files',
        entity_id: updated.id,
        before: { status: existing.status, deleted_at: null },
        after: { status: updated.status, deleted_at: updated.deleted_at },
    });

    return { outcome: 'deleted', file: updated };
}

/** Adapta o repository transacional para o FileStorageService via withActor (AD-4 / AD-17). */
export function createDatabaseStoredFilesStore(
    runWithActor: <T>(actor: Actor, work: (tx: ActorTransaction) => Promise<T>) => Promise<T>,
): StoredFilesStorePort<Actor> {
    return {
        createPendingFile: (actor, input) =>
            runWithActor(actor, (tx) => insertPendingStoredFile(tx, input)),
        findFileById: (actor, fileId) =>
            runWithActor(actor, (tx) => findStoredFileById(tx, fileId)),
        activatePendingFile: (actor, fileId) =>
            runWithActor(actor, (tx) => activatePendingStoredFile(tx, fileId)),
        softDeleteFile: (actor, fileId, canDelete) =>
            runWithActor(actor, (tx) => softDeleteStoredFile(tx, fileId, canDelete)),
    };
}

/** Arquivos ativos de uma entidade, mais recentes primeiro. O RLS limita à Organização do ator. */
export async function listActiveStoredFiles(
    tx: ActorTransaction,
    entityType: StoredFileEntityType,
    entityId: string,
): Promise<StoredFileRecord[]> {
    const rows = await tx.select().from(storedFiles)
        .where(and(eq(storedFiles.entity_type, entityType), eq(storedFiles.entity_id, entityId), eq(storedFiles.status, 'active')))
        .orderBy(desc(storedFiles.created_at), asc(storedFiles.id));
    return rows.map(serializeStoredFile);
}
