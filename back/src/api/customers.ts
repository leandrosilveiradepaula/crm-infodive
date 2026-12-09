import { createDomainRpcHandler } from './rpc-handler';
import type { Account } from '../contracts/account';
import type { DocumentCategory } from '../contracts/document';
import { AccountService } from '../services/AccountService';
import { DocumentService } from '../services/DocumentService';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';

export async function getAccounts(): Promise<Account[]> {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.getAccounts(userId, organizationId);
}

export async function getSimpleAccounts() {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.getSimpleAccounts(userId, organizationId);
}

export async function createAccount(account: Partial<Account>) {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.createAccount(userId, organizationId, account);
}

export async function updateAccount(id: string, updates: Partial<Account>) {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.updateAccount(userId, organizationId, id, updates);
}

export async function deleteAccount(id: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.deleteAccount(userId, organizationId, id);
}

export async function bulkCreateAccounts(accounts: unknown[]) {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.bulkCreateAccounts(userId, organizationId, accounts);
}

export async function getAccountDocuments(accountId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DocumentService.getDocuments(userId, organizationId, 'account', accountId);
}

export async function uploadAccountDocument(accountId: string, formData: FormData) {
    const { userId, organizationId } = await requirePermission('deals:edit');

    const file = formData.get('file') as File | null;
    if (!file) throw new Error('Nenhum arquivo enviado.');

    const category = (formData.get('category') as DocumentCategory) || 'outro';
    const description = (formData.get('description') as string) || '';

    const arrayBuffer = await file.arrayBuffer();

    return await DocumentService.uploadDocument(
        userId,
        organizationId,
        'account',
        accountId,
        {
            name: file.name,
            type: file.type,
            size: file.size,
            arrayBuffer,
        },
        { category, description },
    );
}

export async function getAccountDocumentSignedUrl(documentId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DocumentService.getSignedUrl(userId, organizationId, documentId);
}

export async function deleteAccountDocument(documentId: string) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    return await DocumentService.deleteDocument(userId, organizationId, documentId);
}

export const handleCustomersApi = createDomainRpcHandler('customers', {
    getAccounts,
    getSimpleAccounts,
    createAccount,
    updateAccount,
    deleteAccount,
    bulkCreateAccounts,
    getAccountDocuments,
    uploadAccountDocument,
    getAccountDocumentSignedUrl,
    deleteAccountDocument,
});
