import { callDomainApi, callDomainFormApi } from './rpc-client';
import type { SalesOrder, SalesOrderInstallment, SalesOrderItem } from '@crm/back/contracts/sales';
import type { EntityDocument } from '@crm/back/contracts/document';
import type { SalesAlert } from '@crm/back/contracts/sales-alerts';

const ENDPOINT = '/api/crm/sales';

export async function getSalesAlerts(): Promise<SalesAlert[]> {
    return callDomainApi<SalesAlert[]>(ENDPOINT, 'getSalesAlerts');
}

export interface ExtractedInvoiceData {
    number: string;
    date: string;
    total: number;
    issuer: string;
    boletos: { dueDate: string; amount: number }[];
}

export interface SalesInstallmentWithOrder extends SalesOrderInstallment {
    sales_order: {
        id: string;
        total_value: number;
        status: string;
        deal?: {
            title?: string;
            customer?: {
                name?: string;
            };
        };
    };
}

export async function getSalesOrders(
    dealId?: string,
): Promise<{ success: true; data: SalesOrder[] } | { success: false; error: string }> {
    return callDomainApi<{ success: true; data: SalesOrder[] } | { success: false; error: string }>(
        ENDPOINT,
        'getSalesOrders',
        dealId !== undefined ? [dealId] : [],
    );
}

export async function createSalesOrder(
    order: Partial<SalesOrder>,
    items: Partial<SalesOrderItem>[],
    requestId?: string,
): Promise<{ success: true; data: SalesOrder } | { success: false; error: string }> {
    return callDomainApi<{ success: true; data: SalesOrder } | { success: false; error: string }>(
        ENDPOINT,
        'createSalesOrder',
        requestId !== undefined ? [order, items, requestId] : [order, items],
    );
}

export async function updateSalesOrder(
    id: string,
    updates: Partial<SalesOrder>,
): Promise<{ success: true; data: SalesOrder } | { success: false; error: string }> {
    return callDomainApi<{ success: true; data: SalesOrder } | { success: false; error: string }>(
        ENDPOINT,
        'updateSalesOrder',
        [id, updates],
    );
}

export async function deleteSalesOrder(
    id: string,
): Promise<{ success: true } | { success: false; error: string }> {
    return callDomainApi<{ success: true } | { success: false; error: string }>(
        ENDPOINT,
        'deleteSalesOrder',
        [id],
    );
}

export async function updateInstallmentStatusAction(
    installmentId: string,
    status: string,
): Promise<{ success: true } | { success: false; error: string }> {
    return callDomainApi<{ success: true } | { success: false; error: string }>(
        ENDPOINT,
        'updateInstallmentStatusAction',
        [installmentId, status],
    );
}

export async function processInvoiceAction(
    orderId: string,
    formData: FormData,
): Promise<
    | {
          success: true;
          extractedData: ExtractedInvoiceData;
          fileUrl: string | null;
          warning: string | undefined;
      }
    | { success: false; error: string }
> {
    return callDomainFormApi<
        | {
              success: true;
              extractedData: ExtractedInvoiceData;
              fileUrl: string | null;
              warning: string | undefined;
          }
        | { success: false; error: string }
    >(ENDPOINT, 'processInvoiceAction', [orderId], formData);
}

export async function convertDealToSalesOrdersAction(
    dealId: string,
    extraData: unknown,
    evidenceId: string,
): Promise<
    | {
          success: true;
          orders: SalesOrder[];
          won_at: string;
          replayed: boolean;
          warning?: string;
      }
    | { success: false; error: string }
> {
    return callDomainApi<
        | {
              success: true;
              orders: SalesOrder[];
              won_at: string;
              replayed: boolean;
              warning?: string;
          }
        | { success: false; error: string }
    >(ENDPOINT, 'convertDealToSalesOrdersAction', [dealId, extraData, evidenceId]);
}

export async function downloadDistributorOrderAction(
    dealId: string,
    extraData?: unknown,
): Promise<
    | { success: true; base64: string; fileName: string }
    | { success: false; error: string }
> {
    return callDomainApi<
        | { success: true; base64: string; fileName: string }
        | { success: false; error: string }
    >(
        ENDPOINT,
        'downloadDistributorOrderAction',
        extraData !== undefined ? [dealId, extraData] : [dealId],
    );
}

export async function getAllInstallmentsAction(): Promise<
    { success: true; data: SalesInstallmentWithOrder[] } | { success: false; error: string }
> {
    return callDomainApi<
        { success: true; data: SalesInstallmentWithOrder[] } | { success: false; error: string }
    >(ENDPOINT, 'getAllInstallmentsAction');
}

export async function getSalesOrderDocuments(dealId: string): Promise<EntityDocument[]> {
    return callDomainApi<EntityDocument[]>(ENDPOINT, 'getSalesOrderDocuments', [dealId]);
}

export async function uploadSalesOrderDocument(
    dealId: string,
    formData: FormData,
): Promise<EntityDocument> {
    return callDomainFormApi<EntityDocument>(
        ENDPOINT,
        'uploadSalesOrderDocument',
        [dealId],
        formData,
    );
}

export async function getSalesDocumentSignedUrl(documentId: string): Promise<string> {
    return callDomainApi<string>(ENDPOINT, 'getSalesDocumentSignedUrl', [documentId]);
}

export async function deleteSalesDocument(
    documentId: string,
): Promise<{ success: true; cleanupPending: boolean }> {
    return callDomainApi<{ success: true; cleanupPending: boolean }>(
        ENDPOINT,
        'deleteSalesDocument',
        [documentId],
    );
}

export async function getSignedUrlForRawPath(filePath: string): Promise<string> {
    return callDomainApi<string>(ENDPOINT, 'getSignedUrlForRawPath', [filePath]);
}
