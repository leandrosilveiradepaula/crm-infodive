import { callDomainApi, callDomainFormApi } from './rpc-client';
import type { Account } from '@crm/back/contracts/account';
import type { EntityDocument } from '@crm/back/contracts/document';
import type { CustomerAsset, ServiceContract } from '@crm/back/contracts/postSales';

const ENDPOINT = '/api/crm/customers';

export type AccountMutationResult =
    | { success: true; data: Account; created: boolean }
    | { success: false; error: string };

export async function getAccounts(): Promise<Account[]> {
    return callDomainApi<Account[]>(ENDPOINT, 'getAccounts');
}

export async function getSimpleAccounts(): Promise<Array<{ id: string; name: string }>> {
    return callDomainApi<Array<{ id: string; name: string }>>(ENDPOINT, 'getSimpleAccounts');
}

export async function createAccount(account: Partial<Account>): Promise<AccountMutationResult> {
    return callDomainApi<AccountMutationResult>(ENDPOINT, 'createAccount', [account]);
}

export async function updateAccount(
    id: string,
    updates: Partial<Account>,
): Promise<AccountMutationResult> {
    return callDomainApi<AccountMutationResult>(ENDPOINT, 'updateAccount', [id, updates]);
}

export async function deleteAccount(id: string): Promise<{ success: boolean; error?: string }> {
    return callDomainApi<{ success: boolean; error?: string }>(ENDPOINT, 'deleteAccount', [id]);
}

export async function bulkCreateAccounts(
    accounts: unknown[],
): Promise<{ created: number; updated: number; failed: number; errors: string[] }> {
    return callDomainApi<{ created: number; updated: number; failed: number; errors: string[] }>(
        ENDPOINT,
        'bulkCreateAccounts',
        [accounts],
    );
}

export async function getAccountDocuments(accountId: string): Promise<EntityDocument[]> {
    return callDomainApi<EntityDocument[]>(ENDPOINT, 'getAccountDocuments', [accountId]);
}

export async function uploadAccountDocument(
    accountId: string,
    formData: FormData,
): Promise<EntityDocument> {
    return callDomainFormApi<EntityDocument>(ENDPOINT, 'uploadAccountDocument', [accountId], formData);
}

export async function getAccountDocumentSignedUrl(documentId: string): Promise<string> {
    return callDomainApi<string>(ENDPOINT, 'getAccountDocumentSignedUrl', [documentId]);
}

export async function deleteAccountDocument(
    documentId: string,
): Promise<{ success: true; cleanupPending: boolean }> {
    return callDomainApi<{ success: true; cleanupPending: boolean }>(
        ENDPOINT,
        'deleteAccountDocument',
        [documentId],
    );
}

// Post-sales: Assets
export async function getAccountAssets(accountId: string): Promise<CustomerAsset[]> {
    return callDomainApi<CustomerAsset[]>(ENDPOINT, 'getAccountAssets', [accountId]);
}

export async function createAccountAsset(
    payload: Partial<CustomerAsset>,
): Promise<CustomerAsset> {
    return callDomainApi<CustomerAsset>(ENDPOINT, 'createAccountAsset', [payload]);
}

export async function updateAccountAsset(
    assetId: string,
    updates: Partial<CustomerAsset>,
): Promise<CustomerAsset> {
    return callDomainApi<CustomerAsset>(ENDPOINT, 'updateAccountAsset', [assetId, updates]);
}

export async function deleteAccountAsset(assetId: string): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'deleteAccountAsset', [assetId]);
}

// Post-sales: Service Contracts
export async function getAccountContracts(accountId: string): Promise<ServiceContract[]> {
    return callDomainApi<ServiceContract[]>(ENDPOINT, 'getAccountContracts', [accountId]);
}

export async function createAccountContract(
    payload: Partial<ServiceContract>,
): Promise<ServiceContract> {
    return callDomainApi<ServiceContract>(ENDPOINT, 'createAccountContract', [payload]);
}

export async function updateAccountContract(
    contractId: string,
    updates: Partial<ServiceContract>,
): Promise<ServiceContract> {
    return callDomainApi<ServiceContract>(ENDPOINT, 'updateAccountContract', [contractId, updates]);
}

export async function deleteAccountContract(contractId: string): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'deleteAccountContract', [contractId]);
}
