import { callDomainApi } from './rpc-client';
import type { Contact } from '@crm/back/contracts/contact';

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

export async function getContacts(): Promise<{ contacts: Contact[]; error: string | null }> {
    return callDomainApi<{ contacts: Contact[]; error: string | null }>(ENDPOINT, 'getContacts');
}

export async function createContact(
    contact: Partial<Contact>,
): Promise<{ success: true; data: Contact | undefined } | { success: false; error: string }> {
    return callDomainApi<
        { success: true; data: Contact | undefined } | { success: false; error: string }
    >(ENDPOINT, 'createContact', [contact]);
}

export async function updateContact(
    id: string,
    updates: Partial<Contact>,
): Promise<{ success: true; data: Contact | undefined }> {
    return callDomainApi<{ success: true; data: Contact | undefined }>(ENDPOINT, 'updateContact', [
        id,
        updates,
    ]);
}

export async function deleteContact(
    id: string,
): Promise<{ success: true; data: Contact | undefined }> {
    return callDomainApi<{ success: true; data: Contact | undefined }>(ENDPOINT, 'deleteContact', [
        id,
    ]);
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
