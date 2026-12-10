import type { ProductFields } from '../contracts/catalog';
import { catalogIdArgsSchema, createProductArgsSchema, emptyCatalogArgsSchema, updateProductArgsSchema } from '../contracts/catalog';
import { requireRequestActor } from '../lib/request-actor';
import { createProductService } from '../services/ProductService';
import type { Actor } from '../db/actor';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createProductsApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createProductService> } = {}) {
    const actor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createProductService();
    return createDomainRpcHandler('products', {
        getProducts: declareRpcOperation({ kind: 'read', schema: emptyCatalogArgsSchema, handler: async () => service.list(await actor()) }),
        getManufacturers: declareRpcOperation({ kind: 'read', schema: emptyCatalogArgsSchema, handler: async () => service.manufacturers(await actor()) }),
        createProduct: declareRpcOperation({ kind: 'write', schema: createProductArgsSchema, handler: async (input: ProductFields) => service.create(await actor(), input) }),
        updateProduct: declareRpcOperation({ kind: 'write', schema: updateProductArgsSchema, handler: async (id: string, input: ProductFields) => service.update(await actor(), id, input) }),
        deleteProduct: declareRpcOperation({ kind: 'write', schema: catalogIdArgsSchema, handler: async (id: string) => service.remove(await actor(), id) }),
        duplicateProduct: declareRpcOperation({ kind: 'write', schema: catalogIdArgsSchema, handler: async (id: string) => service.duplicate(await actor(), id) }),
    });
}
export const handleProductsApi = createProductsApi();
