import { createDomainRpcHandler } from './rpc-handler';
import type { Product } from '../contracts/product';
import { ProductService } from '../services/ProductService';
import { AccountService } from '../services/AccountService';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';

export async function getProducts(): Promise<Product[]> {
    const { userId, organizationId } = await requireSessionContext();
    return await ProductService.getProducts(userId, organizationId);
}

export async function getManufacturers() {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.getManufacturers(userId, organizationId);
}

export async function createProduct(product: Partial<Product>) {
    const { userId, organizationId } = await requirePermission('products:create');
    return await ProductService.createProduct(userId, organizationId, product);
}

export async function updateProduct(id: string, updates: Partial<Product>) {
    const { userId, organizationId } = await requirePermission('products:edit');
    return await ProductService.updateProduct(userId, id, organizationId, updates);
}

export async function deleteProduct(id: string) {
    const { userId, organizationId } = await requirePermission('products:delete');
    return await ProductService.deleteProduct(userId, id, organizationId);
}

export async function duplicateProduct(id: string) {
    const { userId, organizationId } = await requirePermission('products:create');
    return await ProductService.duplicateProduct(userId, organizationId, id);
}

export const handleProductsApi = createDomainRpcHandler('products', {
    getProducts,
    getManufacturers,
    createProduct,
    updateProduct,
    deleteProduct,
    duplicateProduct,
});
