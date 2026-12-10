import type { PriceListInput, PriceListPreviewRow } from '../contracts/price-list-import';
import { catalogIdArgsSchema, confirmPriceListArgsSchema, emptyCatalogArgsSchema, previewPriceListArgsSchema } from '../contracts/catalog';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { requireRequestActor } from '../lib/request-actor';
import { createPriceListService } from '../services/PriceListService';
import { authorizeCatalog } from '../services/ProductService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createPriceListsApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createPriceListService>; runWithActor?: typeof withActor } = {}) {
    const actor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createPriceListService();
    return createDomainRpcHandler('price-lists', {
        getPriceLists: declareRpcOperation({ kind: 'read', schema: emptyCatalogArgsSchema, handler: async () => service.list(await actor()) }),
        getPriceListItems: declareRpcOperation({ kind: 'read', schema: catalogIdArgsSchema, handler: async (id: string) => service.items(await actor(), id) }),
        getSupplierCostReferences: declareRpcOperation({ kind: 'read', schema: catalogIdArgsSchema, handler: async (id: string) => service.references(await actor(), id) }),
        previewPriceListAction: declareRpcOperation({ kind: 'write', schema: previewPriceListArgsSchema, handler: async (input: PriceListInput) => service.preview(await actor(), input) }),
        confirmPriceListAction: declareRpcOperation({ kind: 'write', schema: confirmPriceListArgsSchema,
            idempotency: { authorize: async (input: PriceListInput) => {
                const current = await actor();
                authorizeCatalog(current, 'costs:create');
                authorizeCatalog(current, 'products:edit');
                if (input.allowNew) authorizeCatalog(current, 'products:create');
                return current;
            } },
            handler: async (tx: ActorTransaction, input: PriceListInput, expected: PriceListPreviewRow[]) => service.confirmInTransaction(await actor(), tx, input, expected),
        }),
    }, { withActor: deps.runWithActor });
}
export const handlePriceListsApi = createPriceListsApi();
