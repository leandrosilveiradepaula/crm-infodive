import {
    getPriceLists,
    getPriceListItems,
    getSupplierCostReferences,
    previewPriceListAction,
    confirmPriceListAction,
    type PriceList,
} from '../services/PriceListService';
import { createDomainRpcHandler } from './rpc-handler';

export type { PriceList };

export {
    getPriceLists,
    getPriceListItems,
    getSupplierCostReferences,
    previewPriceListAction,
    confirmPriceListAction,
};

export const handlePriceListsApi = createDomainRpcHandler('price-lists', {
    getPriceLists,
    getPriceListItems,
    getSupplierCostReferences,
    previewPriceListAction,
    confirmPriceListAction,
});
