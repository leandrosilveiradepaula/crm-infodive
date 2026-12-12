import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';
import { getSalesAlertsArgsSchema } from '../contracts/sales-alerts';
import { getCommissionStatementArgsSchema } from '../contracts/commission-statement';
import {
    createManualOrderArgsSchema, deleteDraftOrderArgsSchema, listOrdersArgsSchema, payCommissionArgsSchema, registerInstallmentPaymentArgsSchema,
    reverseInstallmentPaymentArgsSchema, updateOrderStatusArgsSchema,
    type CommissionPayment, type InstallmentPayment, type ManualOrderInput, type OrderStatusChange,
} from '../contracts/order';
import { CrmApiError } from '../contracts/api-rpc';
import {
    attachInvoiceArgsSchema, invoiceDownloadArgsSchema, previewInvoiceArgsSchema, requestInvoiceUploadArgsSchema,
    type AttachInvoiceInput, type InvoiceUploadInput,
} from '../contracts/invoice';
import type { Actor, ActorTransaction, withActor } from '../db/actor';
import { canCreateManualOrder } from '../domain/order';
import { permissionScope } from '../domain/permission-matrix';
import { requireRequestActor } from '../lib/request-actor';
import { createCommissionStatementService } from '../services/CommissionStatementService';
import { createInvoiceService } from '../services/InvoiceService';
import { createOrdersService } from '../services/OrderService';
import { SalesService } from '../services/SalesService';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import {
    DistributorOrderService,
    DistributorOrderInputError,
    type DistributorOrderExtraData,
} from '../services/DistributorOrderService';
import { DocumentService } from '../services/DocumentService';
import { createAdminClient } from '../lib/supabase/admin';
import { readCommercialScope } from '../lib/commercial-read-scope';
import { logOperationalError } from '../lib/operational-telemetry';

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

export function createSalesApi(deps: {
    requestActor?: () => Promise<Actor>;
    service?: ReturnType<typeof createOrdersService>;
    invoices?: ReturnType<typeof createInvoiceService>;
    statement?: ReturnType<typeof createCommissionStatementService>;
    runWithActor?: typeof withActor;
} = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createOrdersService();
    const invoices = deps.invoices ?? createInvoiceService();
    const statement = deps.statement ?? createCommissionStatementService();
    return createDomainRpcHandler('sales', {
        getSalesOrders: declareRpcOperation({ kind: 'read', schema: listOrdersArgsSchema,
            handler: async (dealId?: string) => service.list(await requestActor(), dealId) }),
        getSalesAlerts: declareRpcOperation({ kind: 'read', schema: getSalesAlertsArgsSchema,
            handler: async () => service.alerts(await requestActor()) }),
        getCommissionStatement: declareRpcOperation({ kind: 'read', schema: getCommissionStatementArgsSchema,
            handler: async () => statement.get(await requestActor()) }),
        createSalesOrder: declareRpcOperation({ kind: 'write', schema: createManualOrderArgsSchema,
            idempotency: { authorize: async () => {
                const actor = await requestActor();
                if (!canCreateManualOrder(actor.role)) throw new CrmApiError('CRM_FORBIDDEN');
                return actor;
            } },
            handler: async (tx: ActorTransaction, input: ManualOrderInput) => service.createManual(await requestActor(), tx, input) }),
        updateSalesOrderStatus: declareRpcOperation({ kind: 'write', schema: updateOrderStatusArgsSchema,
            handler: async (id: string, change: OrderStatusChange) => service.updateStatus(await requestActor(), id, change) }),
        deleteSalesOrder: declareRpcOperation({ kind: 'write', schema: deleteDraftOrderArgsSchema,
            handler: async (id: string, revision: number) => service.deleteDraft(await requestActor(), id, revision) }),
        requestInvoiceUpload: declareRpcOperation({ kind: 'write', schema: requestInvoiceUploadArgsSchema,
            handler: async (orderId: string, file: InvoiceUploadInput) => invoices.requestUpload(await requestActor(), orderId, file) }),
        previewInvoice: declareRpcOperation({ kind: 'write', schema: previewInvoiceArgsSchema,
            handler: async (orderId: string, fileId: string) => invoices.preview(await requestActor(), orderId, fileId) }),
        attachInvoice: declareRpcOperation({ kind: 'write', schema: attachInvoiceArgsSchema,
            handler: async (orderId: string, input: AttachInvoiceInput) => invoices.attach(await requestActor(), orderId, input) }),
        getInvoiceDownloadUrl: declareRpcOperation({ kind: 'read', schema: invoiceDownloadArgsSchema,
            handler: async (orderId: string) => invoices.downloadUrl(await requestActor(), orderId) }),
        registerInstallmentPayment: declareRpcOperation({ kind: 'write', schema: registerInstallmentPaymentArgsSchema,
            idempotency: { authorize: async () => {
                const actor = await requestActor();
                if (!permissionScope(actor.role, 'installments:edit')) throw new CrmApiError('CRM_FORBIDDEN');
                return actor;
            } },
            handler: async (tx: ActorTransaction, id: string, payment: InstallmentPayment) =>
                service.registerPayment(await requestActor(), tx, id, payment) }),
        reverseInstallmentPayment: declareRpcOperation({ kind: 'write', schema: reverseInstallmentPaymentArgsSchema,
            handler: async (id: string) => service.reversePayment(await requestActor(), id) }),
        payCommission: declareRpcOperation({ kind: 'write', schema: payCommissionArgsSchema,
            idempotency: { authorize: async () => {
                const actor = await requestActor();
                if (!permissionScope(actor.role, 'commissions:pay')) throw new CrmApiError('CRM_FORBIDDEN');
                return actor;
            } },
            handler: async (tx: ActorTransaction, id: string, payment: CommissionPayment) =>
                service.payCommission(await requestActor(), tx, id, payment) }),
        convertDealToSalesOrdersAction,
        downloadDistributorOrderAction,
    }, { withActor: deps.runWithActor });
}

export const handleSalesApi = createSalesApi();
