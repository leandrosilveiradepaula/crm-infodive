import { createDomainRpcHandler } from './rpc-handler';
import type { Contact } from '../contracts/contact';
import { ContactService } from '../services/ContactService';
import { requireSessionContext } from '../lib/auth-server';
import { createAdminClient } from '../lib/supabase/admin';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

export async function getContacts() {
    const { userId, organizationId } = await requireSessionContext();
    return await ContactService.getContacts(userId, organizationId);
}

export async function createContact(contact: Partial<Contact>) {
    const { userId, organizationId } = await requireSessionContext();
    return await ContactService.createContact(userId, organizationId, contact);
}

export async function updateContact(id: string, updates: Partial<Contact>) {
    const { userId, organizationId } = await requireSessionContext();
    return await ContactService.updateContact(userId, id, organizationId, updates);
}

export async function deleteContact(id: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await ContactService.deleteContact(userId, id, organizationId);
}

export async function getContactSuggestions() {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();
    const { data, error } = await supabase
        .from('contact_suggestions')
        .select('*')
        .eq('organization_id', organizationId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

    if (error) {
        throw new Error('Não foi possível consultar sugestões de contato.');
    }
    return data;
}

async function resolveSuggestion(
    id: string,
    action: 'approve' | 'reject' | 'ignore',
    accountId: string | null = null,
    account: { name: string; cnpj: string; ie: string } | null = null,
) {
    const { organizationId, userId } = await requireSessionContext();
    const { data, error } = await createAdminClient().rpc('crm_resolve_contact_suggestion', {
        p_org: organizationId,
        p_actor: userId,
        p_suggestion: id,
        p_action: action,
        p_account: accountId,
        p_new_account: account,
    });
    if (error || data?.success !== true || data.id !== id || data.action !== action) {
        throw new Error(commercialRpcError(error, 'Operação da sugestão não confirmada.'));
    }
    return true;
}

export async function rejectContactSuggestion(id: string) {
    return resolveSuggestion(id, 'reject');
}

export async function ignoreContactForever(id: string, _email: string) {
    void _email;
    // Never trust a client-supplied email; the RPC reads the pending suggestion.
    return resolveSuggestion(id, 'ignore');
}

export async function approveContactSuggestion(
    suggestionId: string,
    _contactData: Record<string, unknown>,
    accountIdToBind: string | null,
    isCreatingNewAccount: boolean,
    newAccountData: { name: string; cnpj: string; ie: string },
) {
    void _contactData;
    if (typeof isCreatingNewAccount !== 'boolean') {
        throw new Error('Seleção de empresa inválida.');
    }
    // Contact identity is authoritative in the persisted suggestion, not in the caller.
    return resolveSuggestion(
        suggestionId,
        'approve',
        isCreatingNewAccount ? null : accountIdToBind,
        isCreatingNewAccount ? newAccountData : null,
    );
}

export async function getAccountsForSelect() {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();

    // Using admin client but scoped by organizationId for security
    const { data, error } = await supabase
        .from('accounts')
        .select('id, name')
        .eq('organization_id', organizationId)
        .order('name');

    if (error) {
        throw new Error('Não foi possível consultar empresas.');
    }

    return data;
}

export const handleContactsApi = createDomainRpcHandler('contacts', {
    getContacts,
    createContact,
    updateContact,
    deleteContact,
    getContactSuggestions,
    rejectContactSuggestion,
    ignoreContactForever,
    approveContactSuggestion,
    getAccountsForSelect,
});
