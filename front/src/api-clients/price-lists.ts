import type { ColumnMapping, ParsedRow } from '@crm/back/contracts/excel';
import type {
    PriceListItem,
    PriceListPreviewRow,
    PriceListSummary,
} from '@crm/back/contracts/price-list-import';
import type { SupplierCostReference } from '@crm/back/contracts/supplier-cost-references';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/price-lists';

export type PriceList = PriceListSummary;
export interface PriceListTemplate {
    id: string;
    manufacturer: string;
    column_mapping: ColumnMapping;
}

export async function getPriceLists(): Promise<
    { success: true; data: PriceListSummary[]; total: number } | { success: false; error: string }
> {
    return callDomainApi(ENDPOINT, 'getPriceLists', []);
}

export async function getPriceListItems(
    id: string,
): Promise<{ success: true; data: PriceListItem[] } | { success: false; error: string }> {
    return callDomainApi(ENDPOINT, 'getPriceListItems', [id]);
}

export async function getSupplierCostReferences(
    productId: string,
): Promise<
    | {
          success: true;
          data: SupplierCostReference[];
          matched: number;
          scanned: number;
          total: number;
      }
    | { success: false; error: string }
> {
    return callDomainApi(ENDPOINT, 'getSupplierCostReferences', [productId]);
}

export async function previewPriceListAction(
    input: unknown,
): Promise<{ success: true; data: PriceListPreviewRow[] } | { success: false; error: string }> {
    return callDomainApi(ENDPOINT, 'previewPriceListAction', [input]);
}

export async function confirmPriceListAction(
    input: unknown,
    expected: unknown,
    requestId: unknown,
): Promise<
    { success: true; id: string; total: number; created: number } | { success: false; error: string }
> {
    return callDomainApi(ENDPOINT, 'confirmPriceListAction', [input, expected, requestId]);
}

export async function importPriceListAction(
    name: string,
    manufacturer: string,
    fileName: string,
    products: ParsedRow[],
): Promise<{ success: false; error: string }> {
    return callDomainApi(ENDPOINT, 'importPriceListAction', [
        name,
        manufacturer,
        fileName,
        products,
    ]);
}

export async function saveTemplateAction(
    manufacturer: string,
    mapping: ColumnMapping,
): Promise<{ success: false; error: string }> {
    return callDomainApi(ENDPOINT, 'saveTemplateAction', [manufacturer, mapping]);
}

export async function getTemplateAction(
    manufacturer: string,
): Promise<{ success: false; error: string }> {
    return callDomainApi(ENDPOINT, 'getTemplateAction', [manufacturer]);
}

export async function deletePriceListAction(
    id: string,
): Promise<{ success: false; error: string }> {
    return callDomainApi(ENDPOINT, 'deletePriceListAction', [id]);
}
