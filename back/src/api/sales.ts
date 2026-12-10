import { createRequire } from 'node:module';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';
import { getSalesAlerts } from './sales-alerts';
import { getSalesAlertsArgsSchema, getSalesOrdersArgsSchema } from '../contracts/sales-alerts';
import { SalesService } from '../services/SalesService';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import {
    DistributorOrderService,
    DistributorOrderInputError,
    type DistributorOrderExtraData,
} from '../services/DistributorOrderService';
import { DocumentService } from '../services/DocumentService';
import type { DocumentCategory } from '../contracts/document';
import type { SalesOrder, SalesOrderItem } from '../contracts/sales';
import { createAdminClient } from '../lib/supabase/admin';
import { InvoiceExtractionError, parseInvoicePdfText, parseInvoiceXml } from '../lib/invoice-extraction';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { readCommercialScope, readScopedOrderRows } from '../lib/commercial-read-scope';
import {
    reserveStorageUpload,
    confirmedStorageLinkRejection,
    queueRejectedStorageUpload,
} from '../lib/storage-upload-intent';
import { logOperationalError } from '../lib/operational-telemetry';

const localRequire = createRequire(import.meta.url);

export async function getSalesOrders(dealId?: string) {
    const { organizationId, userId } = await requireSessionContext();
    const data = await SalesService.getSalesOrders(userId, organizationId, dealId);
    return { success: true as const, data };
}

export async function createSalesOrder(
    order: Partial<SalesOrder>,
    items: Partial<SalesOrderItem>[],
    requestId?: string,
) {
    try {
        const { organizationId, userId } = await requirePermission('deals:edit');
        const data = await SalesService.createSalesOrder(organizationId, order, items, userId, requestId);
        return { success: true as const, data };
    } catch (error) {
        logOperationalError('sales.orders.create', error);
        return { success: false as const, error: 'Não foi possível processar a operação de vendas.' };
    }
}

export async function updateSalesOrder(id: string, updates: Partial<SalesOrder>) {
    try {
        const { organizationId, userId } = await requirePermission('deals:edit');
        const allowed = new Set([
            'status',
            'payment_status',
            'commission_status',
            'billed_at',
            'shipped_at',
            'delivered_at',
        ]);
        if (
            !updates ||
            typeof updates !== 'object' ||
            !Object.keys(updates).length ||
            Object.keys(updates).some((key) => !allowed.has(key))
        ) {
            return { success: false as const, error: 'Campos de alteração do pedido inválidos.' };
        }
        if (
            updates.status !== undefined &&
            ![
                'pedido_gerado',
                'nf_emitida',
                'entregue',
                'cliente_pagou',
                'distribuidor_pagou',
                'comissao_paga',
            ].includes(updates.status)
        ) {
            return { success: false as const, error: 'Status de pedido inválido.' };
        }
        if (updates.commission_status !== undefined && !['pending', 'paid'].includes(updates.commission_status)) {
            return { success: false as const, error: 'Status de comissão inválido.' };
        }
        if (updates.payment_status !== undefined && !['pending', 'paid', 'partial'].includes(updates.payment_status)) {
            return { success: false as const, error: 'Status de pagamento inválido.' };
        }
        const data = await SalesService.updateSalesOrder(organizationId, id, updates, userId);
        return { success: true as const, data };
    } catch (error) {
        logOperationalError('sales.orders.update', error);
        return { success: false as const, error: 'Não foi possível processar a operação de vendas.' };
    }
}

export async function deleteSalesOrder(id: string) {
    try {
        const { organizationId, userId } = await requirePermission('deals:delete');
        await SalesService.deleteSalesOrder(organizationId, id, userId);
        return { success: true as const };
    } catch (error) {
        logOperationalError('sales.orders.delete', error);
        return { success: false as const, error: 'Não foi possível processar a operação de vendas.' };
    }
}

export async function updateInstallmentStatusAction(installmentId: string, status: string) {
    try {
        const { userId, organizationId } = await requirePermission('deals:edit');
        if (!userId || !organizationId) throw new Error('Unauthorized');

        await SalesService.updateInstallmentStatus(organizationId, installmentId, status, userId);
        return { success: true as const };
    } catch (error) {
        logOperationalError('sales.installments.update', error);
        return { success: false as const, error: 'Não foi possível processar a operação de vendas.' };
    }
}

export async function processInvoiceAction(orderId: string, formData: FormData) {
    try {
        const { organizationId, userId } = await requirePermission('deals:edit');
        const file = formData.get('file');
        const confirmSave = formData.get('confirmSave') === 'true';
        if (!(file instanceof File) || !file.size || file.size > 25 * 1024 * 1024) {
            return { success: false as const, error: 'Arquivo ausente ou acima do limite permitido.' };
        }
        const fileExt = file.name.split('.').pop()?.toLowerCase();
        if (fileExt !== 'xml' && fileExt !== 'pdf') {
            return { success: false as const, error: 'Somente XML de NF-e ou DANFE PDF são aceitos.' };
        }
        const supabase = createAdminClient();
        // Validate the order and tenant before parsing or writing any files.
        const scope = await readCommercialScope(supabase, { userId, organizationId });
        const orders = await readScopedOrderRows(supabase, scope, { orderId });
        if (orders.length !== 1) {
            return { success: false as const, error: 'Pedido não encontrado ou acesso negado.' };
        }
        const order = orders[0];
        const arrayBuffer = await file.arrayBuffer();
        const bytes = Buffer.from(arrayBuffer);
        const extractedData =
            fileExt === 'xml'
                ? parseInvoiceXml(bytes.toString('utf8'))
                : await (async () => {
                      if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
                          throw new InvoiceExtractionError('PDF inválido.');
                      }
                      try {
                          const pdfParse = localRequire('pdf-parse') as (
                              input: Buffer,
                          ) => Promise<{ text: string }>;
                          const data = await pdfParse(bytes);
                          return parseInvoicePdfText(data.text);
                      } catch (error) {
                          if (error instanceof InvoiceExtractionError) throw error;
                          throw new InvoiceExtractionError(
                              'Não foi possível ler o PDF. Utilize o XML da NF-e.',
                          );
                      }
                  })();
        // Analysis is read-only; confirmation re-parses the supplied bytes.
        if (!confirmSave) {
            return { success: true as const, extractedData, fileUrl: null, warning: undefined };
        }
        if (order.invoice_url) {
            return {
                success: false as const,
                error: 'O pedido já possui nota fiscal. Revise o registro antes de importar novamente.',
            };
        }
        if (extractedData.boletos.length) {
            const { data: existing, error } = await supabase
                .from('sales_order_installments')
                .select('id')
                .eq('sales_order_id', orderId)
                .eq('organization_id', organizationId)
                .limit(1);
            if (error || !Array.isArray(existing)) {
                return { success: false as const, error: 'Não foi possível verificar as parcelas do pedido.' };
            }
            if (existing.length) {
                return {
                    success: false as const,
                    error: 'Já existem parcelas no pedido. Revise-as antes de importar a nota.',
                };
            }
        }
        const fileName = `${organizationId}/invoices/${orderId}_${crypto.randomUUID()}.${fileExt}`;
        const contentType = fileExt === 'xml' ? 'application/xml' : 'application/pdf';
        const intent = await reserveStorageUpload(supabase, {
            organizationId,
            userId,
            entityType: 'invoice',
            entityId: orderId,
            path: fileName,
        });
        const { error: uploadError } = await supabase.storage
            .from('documents')
            .upload(fileName, arrayBuffer, { contentType, upsert: false });
        if (uploadError) {
            return { success: false as const, error: 'Não foi possível armazenar a nota fiscal.' };
        }

        const installments = extractedData.boletos.map((i) => ({
            dueDate: i.dueDate.split('/').reverse().join('-'),
            amount: i.amount,
        }));
        const { data: linked, error: linkError } = await supabase.rpc('crm_link_invoice_atomic', {
            p_org: organizationId,
            p_actor: userId,
            p_order: orderId,
            p_expected_status: order.status,
            p_path: fileName,
            p_number: extractedData.number,
            p_installments: installments,
        });
        if (linkError || linked?.success !== true) {
            // Storage is not part of the relational transaction. On ambiguous
            // transport failure retain the object, never delete a possibly linked invoice.
            if (confirmedStorageLinkRejection(linkError)) {
                await queueRejectedStorageUpload(supabase, organizationId, userId, intent);
            }
            return {
                success: false as const,
                error: commercialRpcError(
                    linkError,
                    'Gravação da nota não confirmada. Recarregue o pedido antes de tentar novamente.',
                ),
            };
        }
        let warning: string | undefined;
        if (order.deal_id) {
            try {
                await DocumentService.uploadDocument(
                    userId,
                    organizationId,
                    'deal',
                    order.deal_id,
                    {
                        name: file.name,
                        type: contentType,
                        size: file.size,
                        arrayBuffer,
                    },
                    { category: 'nf', description: `Nota Fiscal do pedido ${orderId}` },
                );
            } catch {
                warning =
                    'Nota vinculada ao pedido; cópia na pasta de documentos da oportunidade não confirmada.';
            }
        }
        return { success: true as const, extractedData, fileUrl: fileName, warning };
    } catch (error) {
        if (error instanceof InvoiceExtractionError) {
            return { success: false as const, error: error.message };
        }
        logOperationalError('sales.invoice.process', error);
        return { success: false as const, error: 'Não foi possível processar a nota fiscal.' };
    }
}

export async function convertDealToSalesOrdersAction(
    dealId: string,
    extraData: DistributorOrderExtraData | unknown,
    evidenceId: string,
) {
    try {
        const { userId, organizationId } = await requirePermission('deals:edit');

        // 1. Convert Deal to Sales Orders (Internal Records)
        const result = await SalesService.convertDealToSalesOrders(userId, organizationId, dealId, evidenceId);
        let warning: string | undefined;

        // Avoid duplicate document writes on a replay of the committed closure.
        try {
            if (result.replayed) {
                return {
                    ...result,
                    warning:
                        'Fechamento já registrado. Se necessário, baixe o formulário do distribuidor novamente.',
                };
            }
            const { buffer, fileName } = await DistributorOrderService.generateIngramHWOrder(
                userId,
                dealId,
                organizationId,
                extraData as DistributorOrderExtraData | undefined,
            );

            await DocumentService.uploadDocument(
                userId,
                organizationId,
                'deal',
                dealId,
                {
                    name: fileName,
                    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    size: buffer.length,
                    arrayBuffer: buffer.buffer.slice(
                        buffer.byteOffset,
                        buffer.byteOffset + buffer.byteLength,
                    ) as ArrayBuffer,
                },
                {
                    category: 'outro',
                    description: 'Pedido gerado automaticamente no fechamento.',
                },
            );
        } catch (distributorError) {
            logOperationalError('sales.distributor_order.generate', distributorError);
            warning =
                'Venda e pedidos registrados. O arquivo do distribuidor não foi salvo; use a opção de baixar novamente.';
        }

        return { ...result, warning };
    } catch (error) {
        logOperationalError('sales.deal.convert', error);
        return { success: false as const, error: 'Não foi possível processar a operação de vendas.' };
    }
}

export async function downloadDistributorOrderAction(
    dealId: string,
    extraData?: DistributorOrderExtraData | unknown,
) {
    try {
        const { organizationId, userId } = await requireSessionContext();
        await readCommercialScope(createAdminClient(), { userId, organizationId });
        const { buffer, fileName } = await DistributorOrderService.generateIngramHWOrder(
            userId,
            dealId,
            organizationId,
            extraData as DistributorOrderExtraData | undefined,
        );

        // Convert Buffer to base64 for transfer
        const base64 = buffer.toString('base64');
        return { success: true as const, base64, fileName };
    } catch (error) {
        if (error instanceof DistributorOrderInputError) {
            return { success: false as const, error: error.message };
        }
        logOperationalError('sales.distributor_order.download', error);
        return { success: false as const, error: 'Não foi possível processar a operação de vendas.' };
    }
}

export async function getAllInstallmentsAction() {
    try {
        const { organizationId, userId } = await requireSessionContext();
        const data = await SalesService.getAllInstallments(userId, organizationId);
        return { success: true as const, data };
    } catch (error) {
        logOperationalError('sales.installments.fetch', error);
        return { success: false as const, error: 'Não foi possível processar a operação de vendas.' };
    }
}

// Sales Order Documents (via deal entity — multitenant safe)

export async function getSalesOrderDocuments(dealId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DocumentService.getDocuments(userId, organizationId, 'deal', dealId);
}

export async function uploadSalesOrderDocument(dealId: string, formData: FormData) {
    const { userId, organizationId } = await requirePermission('deals:edit');

    const file = formData.get('file') as File | null;
    if (!file) throw new Error('Nenhum arquivo enviado.');

    const category = (formData.get('category') as DocumentCategory) || 'outro';
    const description = (formData.get('description') as string) || '';
    const arrayBuffer = await file.arrayBuffer();

    return await DocumentService.uploadDocument(
        userId,
        organizationId,
        'deal',
        dealId,
        { name: file.name, type: file.type, size: file.size, arrayBuffer },
        { category, description },
    );
}

export async function getSalesDocumentSignedUrl(documentId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DocumentService.getSignedUrl(userId, organizationId, documentId);
}

export async function deleteSalesDocument(documentId: string) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    return await DocumentService.deleteDocument(userId, organizationId, documentId);
}

export async function getSignedUrlForRawPath(filePath: string) {
    const { organizationId, userId } = await requireSessionContext();
    // Prefix alone is not authorization; the linked order must be visible.
    if (typeof filePath !== 'string' || filePath.length > 1000 || !filePath.startsWith(`${organizationId}/`)) {
        throw new Error('Acesso negado: o arquivo não pertence à sua organização.');
    }

    const supabase = createAdminClient();
    const scope = await readCommercialScope(supabase, { userId, organizationId });
    const orders = await readScopedOrderRows(supabase, scope, { invoicePath: filePath });
    if (orders.length !== 1) throw new Error('Nota fiscal não encontrada ou acesso negado.');
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(filePath, 300);

    if (error || !data?.signedUrl) {
        throw new Error('Erro ao gerar link seguro para o arquivo.');
    }

    return data.signedUrl;
}

export const handleSalesApi = createDomainRpcHandler('sales', {
    getSalesOrders: declareRpcOperation({ schema: getSalesOrdersArgsSchema, kind: 'read', handler: getSalesOrders }),
    getSalesAlerts: declareRpcOperation({ schema: getSalesAlertsArgsSchema, kind: 'read', handler: getSalesAlerts }),
    createSalesOrder,
    updateSalesOrder,
    deleteSalesOrder,
    updateInstallmentStatusAction,
    processInvoiceAction,
    convertDealToSalesOrdersAction,
    downloadDistributorOrderAction,
    getAllInstallmentsAction,
    getSalesOrderDocuments,
    uploadSalesOrderDocument,
    getSalesDocumentSignedUrl,
    deleteSalesDocument,
    getSignedUrlForRawPath,
});
