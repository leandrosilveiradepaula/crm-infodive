import { callDomainApi, callDomainFormApi, RpcClientError } from './rpc-client';
import type { AttachInvoiceInput, InvoicePreview } from '@crm/back/contracts/invoice';
import type { PresignedDownloadGrant, PresignedUploadGrant } from '@crm/back/contracts/stored-file';
import type { OrderRecord, OrderStatusChange } from '@crm/back/contracts/order';
import type { SalesOrderInstallment } from '@crm/back/contracts/sales';
import type { EntityDocument } from '@crm/back/contracts/document';
import type { SalesAlert } from '@crm/back/contracts/sales-alerts';

const ENDPOINT = '/api/crm/sales';

export async function getSalesAlerts(): Promise<SalesAlert[]> {
    return callDomainApi<SalesAlert[]>(ENDPOINT, 'getSalesAlerts');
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

export async function getSalesOrders(dealId?: string): Promise<OrderRecord[]> {
    return callDomainApi<OrderRecord[]>(ENDPOINT, 'getSalesOrders', dealId !== undefined ? [dealId] : []);
}

export async function updateSalesOrderStatus(id: string, change: OrderStatusChange): Promise<OrderRecord> {
    return callDomainApi<OrderRecord>(ENDPOINT, 'updateSalesOrderStatus', [id, change]);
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

/** Sends the file straight to the private bucket and returns what the back read from it. */
export async function uploadInvoice(orderId: string, file: File): Promise<InvoicePreview> {
    // Browsers disagree on the XML MIME type (some send none), so the extension decides.
    const contentType = /\.pdf$/i.test(file.name) ? 'application/pdf' : 'application/xml';
    const grant = await callDomainApi<PresignedUploadGrant>(ENDPOINT, 'requestInvoiceUpload',
        [orderId, { file_name: file.name, content_type: contentType, size_bytes: file.size }]);
    const sent = await fetch(grant.upload_url, {
        method: grant.method,
        headers: { 'Content-Type': grant.required_headers['content-type'] },
        body: file,
    }).then(response => response.ok, () => false);
    if (!sent) throw new RpcClientError('CRM_INTERNAL', 'Não foi possível enviar o arquivo ao armazenamento. Tente novamente.');
    return callDomainApi<InvoicePreview>(ENDPOINT, 'previewInvoice', [orderId, grant.file.id]);
}

export async function attachInvoice(orderId: string, input: AttachInvoiceInput): Promise<OrderRecord> {
    return callDomainApi<OrderRecord>(ENDPOINT, 'attachInvoice', [orderId, input]);
}

export async function getInvoiceDownloadUrl(orderId: string): Promise<string> {
    const grant = await callDomainApi<PresignedDownloadGrant>(ENDPOINT, 'getInvoiceDownloadUrl', [orderId]);
    return grant.download_url;
}

export async function convertDealToSalesOrdersAction(
    dealId: string,
    extraData: unknown,
    evidenceId: string,
): Promise<
    | {
          success: true;
          orders: { id: string }[];
          won_at: string;
          replayed: boolean;
          warning?: string;
      }
    | { success: false; error: string }
> {
    return callDomainApi<
        | {
              success: true;
              orders: { id: string }[];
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
