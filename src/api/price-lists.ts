import {
    getPriceLists,
    getPriceListItems,
    getSupplierCostReferences,
    previewPriceListAction,
    confirmPriceListAction,
    importPriceListAction,
    saveTemplateAction,
    getTemplateAction,
    deletePriceListAction,
    type PriceList,
    type PriceListTemplate,
} from '../services/PriceListService';
import { createDomainRpcHandler } from './rpc-handler';

export type { PriceList, PriceListTemplate };

export {
    getPriceLists,
    getPriceListItems,
    getSupplierCostReferences,
    previewPriceListAction,
    confirmPriceListAction,
    importPriceListAction,
    saveTemplateAction,
    getTemplateAction,
    deletePriceListAction,
};

export const handlePriceListsApi = createDomainRpcHandler('price-lists', {
    getPriceLists,
    getPriceListItems,
    getSupplierCostReferences,
    previewPriceListAction,
    confirmPriceListAction,
    importPriceListAction,
    saveTemplateAction,
    getTemplateAction,
    deletePriceListAction,
});
