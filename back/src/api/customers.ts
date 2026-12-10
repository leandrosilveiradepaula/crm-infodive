import {
    accountBillingUpdateArgsSchema,
    accountCreateArgsSchema,
    accountDeleteArgsSchema,
    accountDocumentConfirmArgsSchema,
    accountDocumentDeleteArgsSchema,
    accountDocumentDownloadArgsSchema,
    accountDocumentListArgsSchema,
    accountDocumentUploadRequestArgsSchema,
    accountGetArgsSchema,
    accountListArgsSchema,
    accountUpdateArgsSchema,
    type AccountBillingUpdateInput,
    type AccountCreateInput,
    type AccountDocumentConfirmInput,
    type AccountDocumentUploadRequestInput,
    type AccountUpdateInput,
} from '../contracts/account';
import { requireSessionContext } from '../lib/auth-server';
import { requireRequestActor } from '../lib/request-actor';
import { AccountService, createAccountsService } from '../services/AccountService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

/** Legado Supabase: será retirado na Story 6.1 quando o funil portar para o banco novo. */
export async function getSimpleAccounts() {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.getSimpleAccounts(userId, organizationId);
}

/** Legado Supabase: será portado e substituído na Story 5.3 (importação de Contas por planilha). */
export async function bulkCreateAccounts(accounts: unknown[]) {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.bulkCreateAccounts(userId, organizationId, accounts);
}

export function createCustomersApi(deps: {
    readonly requireActor?: typeof requireRequestActor;
    readonly accountService?: ReturnType<typeof createAccountsService>;
} = {}) {
    const requireActor = deps.requireActor ?? requireRequestActor;
    const service = deps.accountService ?? createAccountsService();

    return createDomainRpcHandler('customers', {
        getAccounts: declareRpcOperation({
            kind: 'read',
            schema: accountListArgsSchema,
            handler: async () => service.list(await requireActor()),
        }),
        getAccount: declareRpcOperation({
            kind: 'read',
            schema: accountGetArgsSchema,
            handler: async (input: { id: string }) => service.get(await requireActor(), input),
        }),
        createAccount: declareRpcOperation({
            kind: 'write',
            schema: accountCreateArgsSchema,
            handler: async (input: AccountCreateInput) => service.create(await requireActor(), input),
        }),
        updateAccount: declareRpcOperation({
            kind: 'write',
            schema: accountUpdateArgsSchema,
            handler: async (input: AccountUpdateInput) => service.update(await requireActor(), input),
        }),
        updateAccountBilling: declareRpcOperation({
            kind: 'write',
            schema: accountBillingUpdateArgsSchema,
            handler: async (input: AccountBillingUpdateInput) => service.updateBilling(await requireActor(), input),
        }),
        deleteAccount: declareRpcOperation({
            kind: 'write',
            schema: accountDeleteArgsSchema,
            handler: async (input: { id: string }) => service.remove(await requireActor(), input),
        }),
        listAccountDocuments: declareRpcOperation({
            kind: 'read',
            schema: accountDocumentListArgsSchema,
            handler: async (input: { account_id: string }) => service.listDocuments(await requireActor(), input),
        }),
        requestAccountDocumentUpload: declareRpcOperation({
            kind: 'write',
            schema: accountDocumentUploadRequestArgsSchema,
            handler: async (input: AccountDocumentUploadRequestInput) =>
                service.requestDocumentUpload(await requireActor(), input),
        }),
        confirmAccountDocumentUpload: declareRpcOperation({
            kind: 'write',
            schema: accountDocumentConfirmArgsSchema,
            handler: async (input: AccountDocumentConfirmInput) =>
                service.confirmDocumentUpload(await requireActor(), input),
        }),
        getAccountDocumentDownload: declareRpcOperation({
            kind: 'read',
            schema: accountDocumentDownloadArgsSchema,
            handler: async (input: { document_id: string }) =>
                service.getDocumentDownload(await requireActor(), input),
        }),
        deleteAccountDocument: declareRpcOperation({
            kind: 'write',
            schema: accountDocumentDeleteArgsSchema,
            handler: async (input: { document_id: string }) =>
                service.deleteDocument(await requireActor(), input),
        }),
        getSimpleAccounts,
        bulkCreateAccounts,
    });
}

export const handleCustomersApi = createCustomersApi();
