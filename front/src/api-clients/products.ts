import { callDomainApi } from './rpc-client';
import type { Product } from '@crm/back/contracts/product';

const ENDPOINT = '/api/crm/products';

export async function getProducts(): Promise<Product[]> {
    return callDomainApi<Product[]>(ENDPOINT, 'getProducts');
}

export async function getManufacturers(): Promise<Array<{ id: string; name: string }>> {
    return callDomainApi<Array<{ id: string; name: string }>>(ENDPOINT, 'getManufacturers');
}

export async function createProduct(
    product: Partial<Product>,
): Promise<{ success: true; data: Product } | { success: false; error: string }> {
    return callDomainApi<{ success: true; data: Product } | { success: false; error: string }>(
        ENDPOINT,
        'createProduct',
        [product],
    );
}

export async function updateProduct(
    id: string,
    updates: Partial<Product>,
): Promise<{ success: true } | { success: false; error: string }> {
    return callDomainApi<{ success: true } | { success: false; error: string }>(
        ENDPOINT,
        'updateProduct',
        [id, updates],
    );
}

export async function deleteProduct(
    id: string,
): Promise<{ success: true } | { success: false; error: string }> {
    return callDomainApi<{ success: true } | { success: false; error: string }>(
        ENDPOINT,
        'deleteProduct',
        [id],
    );
}

export async function duplicateProduct(
    id: string,
): Promise<{ success: true; data: Product } | { success: false; error: string }> {
    return callDomainApi<{ success: true; data: Product } | { success: false; error: string }>(
        ENDPOINT,
        'duplicateProduct',
        [id],
    );
}
