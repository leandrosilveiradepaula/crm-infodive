import { callDomainApi } from './rpc-client';
import type { ContactCreateInput, ContactUpdateInput, ContactRecord, ContactDirectoryRecord } from '@crm/back/contracts/contact';
const ENDPOINT = '/api/crm/contacts';

/** Every Contato of the Organization, with the name of its Conta (Parceiros e Stakeholders). */
export async function getContactDirectory(): Promise<ContactDirectoryRecord[]> {
    return callDomainApi<ContactDirectoryRecord[]>(ENDPOINT, 'getContactDirectory', []);
}

export async function getContacts(accountId: string): Promise<ContactRecord[]> {
    return callDomainApi<ContactRecord[]>(ENDPOINT, 'getContacts', [{ account_id: accountId }]);
}
export async function createContact(input: ContactCreateInput): Promise<ContactRecord> {
    return callDomainApi<ContactRecord>(ENDPOINT, 'createContact', [input]);
}
export async function updateContact(input: ContactUpdateInput): Promise<ContactRecord> {
    return callDomainApi<ContactRecord>(ENDPOINT, 'updateContact', [input]);
}
export async function deleteContact(accountId: string, id: string): Promise<{ id: string; deleted: true }> {
    return callDomainApi<{ id: string; deleted: true }>(ENDPOINT, 'deleteContact', [{ account_id: accountId, id }]);
}
