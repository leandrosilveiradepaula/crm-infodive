import { callDomainApi } from './rpc-client';
import type { ContactCreateInput, ContactUpdateInput, ContactRecord } from '@crm/back/contracts/contact';
const ENDPOINT = '/api/crm/contacts';

export interface ContactSuggestionRecord {
    id: string;
    organization_id?: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    role: string | null;
    company_name: string | null;
    status?: string;
    created_at?: string;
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

export async function getContactSuggestions(): Promise<ContactSuggestionRecord[]> {
    return callDomainApi<ContactSuggestionRecord[]>(ENDPOINT, 'getContactSuggestions');
}

export async function rejectContactSuggestion(id: string): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'rejectContactSuggestion', [id]);
}

export async function ignoreContactForever(id: string, email: string): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'ignoreContactForever', [id, email]);
}

export async function approveContactSuggestion(
    suggestionId: string,
    contactData: Record<string, unknown>,
    accountIdToBind: string | null,
    isCreatingNewAccount: boolean,
    newAccountData: { name: string; cnpj: string; ie: string },
): Promise<boolean> {
    return callDomainApi<boolean>(ENDPOINT, 'approveContactSuggestion', [
        suggestionId,
        contactData,
        accountIdToBind,
        isCreatingNewAccount,
        newAccountData,
    ]);
}

export async function getAccountsForSelect(): Promise<Array<{ id: string; name: string }>> {
    return callDomainApi<Array<{ id: string; name: string }>>(ENDPOINT, 'getAccountsForSelect');
}
