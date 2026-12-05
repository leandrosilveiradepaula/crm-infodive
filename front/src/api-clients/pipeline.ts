import { callDomainApi, callDomainFormApi } from './rpc-client';
import type { Deal, DealProduct } from '@crm/back/contracts/deal';
import type { Profile } from '@crm/back/contracts/profile';
import type { Account } from '@crm/back/contracts/account';
import type { Contact } from '@crm/back/contracts/contact';
import type { Product } from '@crm/back/contracts/product';
import type { Proposal } from '@crm/back/contracts/proposal';
import type { EntityDocument } from '@crm/back/contracts/document';
import type { Handover } from '@crm/back/contracts/handover';

const ENDPOINT = '/api/crm/pipeline';

export interface PipelineData {
    deals: Deal[];
    profile: Profile | null;
    distributors: Account[];
    allAccounts: Account[];
}

export interface EditorDistributor {
    id: string;
    name: string;
    cnpj: string | null;
    payment_terms: string | null;
    logo_url: string | null;
    account_branches: Array<{ id: string; name: string; cnpj: string | null }>;
    account_contacts: Array<{
        id: string;
        name: string;
        email: string | null;
        mobile_phone: string | null;
        landline_phone: string | null;
        role: string | null;
    }>;
}

export async function getPipelineData(): Promise<PipelineData> {
    return callDomainApi<PipelineData>(ENDPOINT, 'getPipelineData');
}

export async function getAccountContacts(accountId?: string | null): Promise<Contact[]> {
    return callDomainApi<Contact[]>(ENDPOINT, 'getAccountContacts', [accountId]);
}

export async function updateDealStage(
    dealId: string,
    newStage: string,
    probability?: number,
    dealTitle?: string,
): Promise<void> {
    await callDomainApi<null>(ENDPOINT, 'updateDealStage', [dealId, newStage, probability, dealTitle]);
}

export async function createDeal(deal: Partial<Deal>): Promise<Deal> {
    return callDomainApi<Deal>(ENDPOINT, 'createDeal', [deal]);
}

export async function getDealDetails(dealId: string): Promise<Deal | null> {
    return callDomainApi<Deal | null>(ENDPOINT, 'getDealDetails', [dealId]);
}

export async function updateDeal(dealId: string, updates: Partial<Deal>): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'updateDeal', [dealId, updates]);
}

export async function deleteDealEntry(dealId: string): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'deleteDealEntry', [dealId]);
}

export async function duplicateDealEntry(dealId: string): Promise<Deal> {
    return callDomainApi<Deal>(ENDPOINT, 'duplicateDealEntry', [dealId]);
}

export async function fetchProducts(): Promise<Product[]> {
    return callDomainApi<Product[]>(ENDPOINT, 'fetchProducts');
}

export async function getAccounts(): Promise<Array<{ id: string; name: string }>> {
    return callDomainApi<Array<{ id: string; name: string }>>(ENDPOINT, 'getAccounts');
}

export async function addDealProduct(
    dealId: string,
    product: Partial<DealProduct>,
): Promise<DealProduct> {
    return callDomainApi<DealProduct>(ENDPOINT, 'addDealProduct', [dealId, product]);
}

export async function removeDealProduct(itemId: string): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'removeDealProduct', [itemId]);
}

export async function bulkRemoveDealProducts(itemIds: string[]): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'bulkRemoveDealProducts', [itemIds]);
}

export async function updateDealProduct(
    itemId: string,
    updates: Partial<DealProduct>,
): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'updateDealProduct', [itemId, updates]);
}

export async function reorderDealProducts(
    items: { id: string; display_order: number }[],
): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'reorderDealProducts', [items]);
}

export async function bulkAddDealProducts(
    dealId: string,
    products: Partial<DealProduct>[],
): Promise<DealProduct[]> {
    return callDomainApi<DealProduct[]>(ENDPOINT, 'bulkAddDealProducts', [dealId, products]);
}

export async function fetchProposals(dealId: string): Promise<Proposal[]> {
    return callDomainApi<Proposal[]>(ENDPOINT, 'fetchProposals', [dealId]);
}

export async function deleteProposal(id: string, dealId?: string): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'deleteProposal', [id, dealId]);
}

export async function createProposal(
    payload: Partial<Proposal> | Record<string, unknown>,
): Promise<Proposal> {
    return callDomainApi<Proposal>(ENDPOINT, 'createProposal', [payload]);
}

export async function updateProposal(
    proposalId: string,
    updates: Partial<Proposal>,
): Promise<Proposal> {
    return callDomainApi<Proposal>(ENDPOINT, 'updateProposal', [proposalId, updates]);
}

export async function getOrCreateRoom(
    dealId: string,
): Promise<{ room?: Record<string, unknown>; error?: string }> {
    return callDomainApi<{ room?: Record<string, unknown>; error?: string }>(
        ENDPOINT,
        'getOrCreateRoom',
        [dealId],
    );
}

// Deal Documents

export async function getDealDocuments(dealId: string): Promise<EntityDocument[]> {
    return callDomainApi<EntityDocument[]>(ENDPOINT, 'getDealDocuments', [dealId]);
}

export async function uploadDealDocument(
    dealId: string,
    formData: FormData,
): Promise<EntityDocument> {
    return callDomainFormApi<EntityDocument>(ENDPOINT, 'uploadDealDocument', [dealId], formData);
}

export async function getDealDocumentSignedUrl(documentId: string): Promise<string> {
    return callDomainApi<string>(ENDPOINT, 'getDealDocumentSignedUrl', [documentId]);
}

export async function deleteDealDocument(
    documentId: string,
): Promise<{ success: true; cleanupPending: boolean }> {
    return callDomainApi<{ success: true; cleanupPending: boolean }>(
        ENDPOINT,
        'deleteDealDocument',
        [documentId],
    );
}

// Handover

export async function getHandover(dealId: string): Promise<Handover | null> {
    return callDomainApi<Handover | null>(ENDPOINT, 'getHandover', [dealId]);
}

export async function createHandover(handover: Partial<Handover>): Promise<Handover> {
    return callDomainApi<Handover>(ENDPOINT, 'createHandover', [handover]);
}

export async function updateHandover(
    id: string,
    updates: Partial<Handover>,
): Promise<Handover> {
    return callDomainApi<Handover>(ENDPOINT, 'updateHandover', [id, updates]);
}

// Proposal Editor

export async function fetchDealForEditor(dealId: string): Promise<Deal> {
    return callDomainApi<Deal>(ENDPOINT, 'fetchDealForEditor', [dealId]);
}

export async function fetchDistributorsForEditor(): Promise<EditorDistributor[]> {
    return callDomainApi<EditorDistributor[]>(ENDPOINT, 'fetchDistributorsForEditor');
}
