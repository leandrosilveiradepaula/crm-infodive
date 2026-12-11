import { randomUUID } from 'node:crypto';
import { CrmApiError } from '../contracts/api-rpc';
import type { Permission } from '../contracts/auth';
import { DEFAULT_DELIVERY_STEPS, type DeliveryDetails, type SaveDeliveryTemplateInput, type UpdateDeliveryInput } from '../contracts/handover';
import { STORED_FILE_MAX_BYTES, type PresignedDownloadGrant } from '../contracts/stored-file';
import { ActorUnavailableError, withActor, type Actor, type ActorTransaction } from '../db/actor';
import { buildDeliverySteps, deliveryStatusAfterSave, presentDeliveryTemplates } from '../domain/delivery';
import { buildStoredFileObjectKey } from '../domain/file-access';
import { roleAllowsPermission } from '../domain/permission-matrix';
import { requireActorPermission } from '../lib/server-authorization';
import * as delivery from '../repositories/delivery-checklists-repository';
import { findProfileById } from '../repositories/profiles-repository';
import { listOrders } from '../repositories/sales-orders-repository';
import { createS3StorageBucketRepository, type StorageBucketPort, type StorageObjectWriter } from '../repositories/storage-bucket-repository';
import { activatePendingStoredFile, findStoredFileById, insertPendingStoredFile } from '../repositories/stored-files-repository';
import { renderAcceptanceTerm } from './AcceptanceTermService';

const TERM_CATEGORY = 'acceptance_term';
const PDF_TYPE = 'application/pdf';
type DeliveryBucket = StorageObjectWriter & Pick<StorageBucketPort, 'createPresignedDownloadUrl'>;

async function requireOrder(tx: ActorTransaction, actor: Actor, orderId: string, permission: Permission) {
    const [order] = await listOrders(tx, { id: orderId });
    if (!order) throw new CrmApiError('CRM_NOT_FOUND', 'Pedido não encontrado.');
    requireActorPermission(actor, permission, { organizationId: order.organization_id, ownerId: order.owner_id });
    return order;
}

async function requireResponsible(tx: ActorTransaction, actor: Actor, id: string) {
    const profile = await findProfileById(tx, id);
    if (profile?.status !== 'active' || profile.organization_id !== actor.organizationId) {
        throw new CrmApiError('CRM_VALIDATION', 'Selecione um responsável ativo desta Organização.');
    }
    return profile;
}

async function requireChecklist(tx: ActorTransaction, orderId: string, revision: number, lock = false) {
    const row = await delivery.findDeliveryChecklist(tx, orderId, lock);
    if (!row) throw new CrmApiError('CRM_NOT_FOUND', 'Checklist de entrega não encontrado.');
    if (row.revision !== revision) throw new CrmApiError('CRM_CONFLICT');
    return row;
}

export function createHandoverService(deps: {
    runWithActor?: typeof withActor; bucket?: DeliveryBucket; now?: () => Date;
} = {}) {
    const db = deps.runWithActor ?? withActor;
    const now = deps.now ?? (() => new Date());
    let bucket = deps.bucket;
    const storage = () => bucket ??= createS3StorageBucketRepository();

    const run: typeof withActor = async (actor, work) => {
        try {
            return await db(actor, work);
        } catch (error) {
            if (error instanceof ActorUnavailableError) throw new CrmApiError('CRM_UNAUTHENTICATED');
            throw error;
        }
    };

    return {
        listTemplates(actor: Actor) {
            requireActorPermission(actor, 'settings:manage_organization', { organizationId: actor.organizationId });
            return run(actor, async tx => presentDeliveryTemplates(await delivery.listDeliveryTemplates(tx)));
        },

        saveTemplate(actor: Actor, input: SaveDeliveryTemplateInput) {
            requireActorPermission(actor, 'settings:manage_organization', { organizationId: actor.organizationId });
            return run(actor, async tx => {
                if (!await delivery.saveDeliveryTemplate(tx, input)) throw new CrmApiError('CRM_CONFLICT');
                return presentDeliveryTemplates(await delivery.listDeliveryTemplates(tx));
            });
        },

        get(actor: Actor, orderId: string): Promise<DeliveryDetails> {
            return run(actor, async tx => {
                await requireOrder(tx, actor, orderId, 'delivery:read');
                const row = await delivery.findDeliveryChecklist(tx, orderId);
                const assigneePermission = row ? 'delivery:edit' : 'delivery:create';
                const assignees = roleAllowsPermission(actor.role, assigneePermission) ? await delivery.listDeliveryAssignees(tx) : [];
                const responsible = row ? await findProfileById(tx, row.responsible_id) : undefined;
                return { checklist: row ? delivery.presentDeliveryChecklist(row, responsible?.name ?? 'Responsável') : null, assignees };
            });
        },

        create(actor: Actor, orderId: string, responsibleId: string) {
            requireActorPermission(actor, 'delivery:create', { organizationId: actor.organizationId });
            return run(actor, async tx => {
                await requireOrder(tx, actor, orderId, 'delivery:create');
                const responsible = await requireResponsible(tx, actor, responsibleId);
                const categories = await delivery.listOrderItemCategories(tx, orderId);
                const templates = presentDeliveryTemplates(await delivery.listDeliveryTemplates(tx));
                const row = await delivery.insertDeliveryChecklist(tx, orderId, responsible.id, buildDeliverySteps(categories, templates));
                if (!row) throw new CrmApiError('CRM_CONFLICT', 'Este Pedido já tem checklist de entrega.');
                return delivery.presentDeliveryChecklist(row, responsible.name);
            });
        },

        update(actor: Actor, orderId: string, input: UpdateDeliveryInput) {
            requireActorPermission(actor, 'delivery:edit', { organizationId: actor.organizationId });
            return run(actor, async tx => {
                await requireOrder(tx, actor, orderId, 'delivery:edit');
                const previous = await requireChecklist(tx, orderId, input.revision);
                const steps = previous.steps ?? DEFAULT_DELIVERY_STEPS;
                if (Object.keys(input.checklist).length !== steps.length || steps.some(step => !Object.hasOwn(input.checklist, step.key))) {
                    throw new CrmApiError('CRM_VALIDATION', 'Envie os itens do checklist deste Pedido.');
                }
                const responsible = await requireResponsible(tx, actor, input.responsible_id);
                const row = await delivery.updateDeliveryChecklist(tx, previous, input, deliveryStatusAfterSave(input.checklist), now());
                if (!row) throw new CrmApiError('CRM_CONFLICT');
                return delivery.presentDeliveryChecklist(row, responsible.name);
            });
        },

        issueTerm(actor: Actor, orderId: string, revision: number) {
            requireActorPermission(actor, 'delivery:edit', { organizationId: actor.organizationId });
            return run(actor, async tx => {
                const order = await requireOrder(tx, actor, orderId, 'delivery:edit');
                const checklist = await requireChecklist(tx, orderId, revision, true);
                const responsible = await requireResponsible(tx, actor, checklist.responsible_id);
                const date = now();
                const bytes = await renderAcceptanceTerm({
                    dealTitle: order.deal_title ?? `Pedido ${order.id.slice(0, 8)}`,
                    customerName: order.customer_name ?? 'Cliente',
                    items: order.items.map(({ name, quantity }) => ({ name, quantity })),
                    checklist: checklist.checklist,
                    steps: checklist.steps ?? DEFAULT_DELIVERY_STEPS,
                    technicalLeadName: responsible.name,
                    date: date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
                });
                if (bytes.length > STORED_FILE_MAX_BYTES) throw new CrmApiError('CRM_VALIDATION', 'O termo de aceite ultrapassa o tamanho permitido.');

                const id = randomUUID();
                const fileName = `termo_aceite_${order.id.slice(0, 8)}.pdf`;
                const objectKey = buildStoredFileObjectKey({
                    organizationId: actor.organizationId, entityType: 'sales_order', entityId: orderId, fileId: id, fileName,
                });
                await insertPendingStoredFile(tx, {
                    id, entityType: 'sales_order', entityId: orderId, category: TERM_CATEGORY,
                    fileName, objectKey, contentType: PDF_TYPE, sizeBytes: bytes.length,
                });
                await storage().putObject({ organizationId: actor.organizationId, objectKey, contentType: PDF_TYPE, bytes });
                if (!await activatePendingStoredFile(tx, id)) throw new CrmApiError('CRM_CONFLICT');
                const saved = await delivery.linkAcceptanceTerm(tx, checklist, id, date);
                if (!saved) throw new CrmApiError('CRM_CONFLICT');
                return delivery.presentDeliveryChecklist(saved, responsible.name);
            });
        },

        async downloadTerm(actor: Actor, orderId: string): Promise<PresignedDownloadGrant> {
            const file = await run(actor, async tx => {
                await requireOrder(tx, actor, orderId, 'delivery:read');
                const checklist = await delivery.findDeliveryChecklist(tx, orderId);
                const term = checklist?.acceptance_term_file_id ? await findStoredFileById(tx, checklist.acceptance_term_file_id) : null;
                if (!term || term.status !== 'active' || term.entity_type !== 'sales_order' || term.entity_id !== orderId
                    || term.category !== TERM_CATEGORY || term.content_type !== PDF_TYPE || term.organization_id !== actor.organizationId) {
                    throw new CrmApiError('CRM_NOT_FOUND', 'Termo de aceite não encontrado.');
                }
                return term;
            });
            const grant = await storage().createPresignedDownloadUrl({
                organizationId: actor.organizationId, objectKey: file.object_key, fileName: file.file_name, contentType: PDF_TYPE,
            });
            return { file_id: file.id, download_url: grant.url, method: grant.method, expires_in_seconds: grant.expiresInSeconds };
        },
    };
}
