import { randomUUID } from 'node:crypto';
import { CrmApiError } from '../contracts/api-rpc';
import type { Product } from '../contracts/product';
import type { Permission } from '../contracts/auth';
import { productCreateSchema, productUpdateSchema, type ProductFields } from '../contracts/catalog';
import { validateProductMutation } from '../contracts/product-mutation-validation';
import { withActor, type Actor } from '../db/actor';
import { canAccessPermission, roleAllowsPermission } from '../domain/permission-matrix';
import * as repository from '../repositories/catalog-repository';
import { appendAuditEvent } from '../repositories/audit-events-repository';

export function productSnapshot(product: Product) {
    return { name: product.name, sku: product.sku, brand: product.brand, category: product.category,
        subcategory: product.subcategory ?? null, description: product.description, icon: product.icon ?? null,
        show_sku_on_proposal: product.show_sku_on_proposal ?? true };
}
export function authorizeCatalog(actor: Actor, permission: Permission) {
    if (!roleAllowsPermission(actor.role, permission)) throw new CrmApiError('CRM_FORBIDDEN');
}
export function catalogError(error: unknown): never {
    const cause = error && typeof error === 'object' && 'cause' in error ? error.cause : error;
    const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
    if (code === '23505') throw new CrmApiError('CRM_CONFLICT', 'Este SKU já está cadastrado.');
    if (code === '23503' || code === '23001') throw new CrmApiError('CRM_CONFLICT', 'O produto possui vínculos e não pode ser excluído.');
    throw error;
}
export function createProductService(deps: { runWithActor?: typeof withActor } = {}) {
    const run = deps.runWithActor ?? withActor;
    return {
        async list(actor: Actor) {
            authorizeCatalog(actor, 'products:read');
            return run(actor, repository.listCatalogProducts);
        },
        async manufacturers(actor: Actor) {
            authorizeCatalog(actor, 'products:read');
            const products = await run(actor, repository.listCatalogProducts);
            return [...new Set(products.map(product => product.brand))].sort().map(name => ({ id: name, name }));
        },
        async create(actor: Actor, fields: ProductFields) {
            authorizeCatalog(actor, 'products:create');
            const parsed = productCreateSchema.safeParse(fields);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const input = validateProductMutation(parsed.data, true)!;
            try {
                return await run(actor, async tx => {
                    await repository.lockCatalog(tx);
                    if ((await repository.listCatalogProducts(tx)).length >= 1000) throw new CrmApiError('CRM_VALIDATION', 'Limite de 1.000 produtos atingido.');
                    const product = await repository.insertCatalogProduct(tx, input);
                    await appendAuditEvent(tx, { action: 'product.created', entity: 'products', entity_id: product.id, before: null, after: productSnapshot(product) });
                    return { success: true as const, data: product };
                });
            } catch (error) { return catalogError(error); }
        },
        async update(actor: Actor, id: string, fields: ProductFields) {
            authorizeCatalog(actor, 'products:edit');
            const parsed = productUpdateSchema.safeParse(fields);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            try {
                return await run(actor, async tx => {
                    await repository.lockCatalog(tx);
                    const before = await repository.findCatalogProduct(tx, id);
                    const after = await repository.updateCatalogProduct(tx, id, validateProductMutation(parsed.data, false)!);
                    await appendAuditEvent(tx, { action: 'product.updated', entity: 'products', entity_id: id, before: productSnapshot(before), after: productSnapshot(after) });
                    return { success: true as const };
                });
            } catch (error) { return catalogError(error); }
        },
        async remove(actor: Actor, id: string) {
            authorizeCatalog(actor, 'products:delete');
            try {
                return await run(actor, async tx => {
                    await repository.lockCatalog(tx);
                    const before = await repository.findCatalogProduct(tx, id);
                    const hasLinks = await repository.productHasCostLinks(tx, id);
                    if (!canAccessPermission(actor, 'products:delete', { organizationId: before.organization_id, hasLinks }))
                        throw new CrmApiError('CRM_CONFLICT', 'O produto possui vínculos e não pode ser excluído.');
                    await repository.removeCatalogProduct(tx, id);
                    await appendAuditEvent(tx, { action: 'product.deleted', entity: 'products', entity_id: id, before: productSnapshot(before), after: null });
                    return { success: true as const };
                });
            } catch (error) { return catalogError(error); }
        },
        async duplicate(actor: Actor, id: string) {
            authorizeCatalog(actor, 'products:create');
            return run(actor, async tx => {
                await repository.lockCatalog(tx);
                const original = await repository.findCatalogProduct(tx, id);
                if ((await repository.listCatalogProducts(tx)).length >= 1000) throw new CrmApiError('CRM_VALIDATION', 'Limite de 1.000 produtos atingido.');
                const product = await repository.insertCatalogProduct(tx, { ...original, name: original.name.slice(0, 492) + ' (Cópia)', sku: original.sku.slice(0, 257) + '-COPY-' + randomUUID() });
                await appendAuditEvent(tx, { action: 'product.created', entity: 'products', entity_id: product.id, before: null, after: productSnapshot(product) });
                return { success: true as const, data: product };
            });
        },
    };
}
