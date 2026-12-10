import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';
import { z } from 'zod';
import { contactCreateInputSchema, contactIdInputSchema, contactListInputSchema, contactUpdateInputSchema, type ContactCreateInput, type ContactUpdateInput } from '../contracts/contact';
import { createContactsService } from '../services/ContactService';
import { requireRequestActor } from '../lib/request-actor';
import { requireSessionContext } from '../lib/auth-server';
import { createAdminClient } from '../lib/supabase/admin';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

// Sugestões permanecem no legado até a Story 10.6 portar a caixa de e-mail. A aprovação criava
// Conta e Contato no banco antigo, por isso fica fora da API; a 10.6 a reabilita na base nova.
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

async function resolveSuggestion(id: string, action: 'reject' | 'ignore') {
    const { organizationId, userId } = await requireSessionContext();
    const { data, error } = await createAdminClient().rpc('crm_resolve_contact_suggestion', {
        p_org: organizationId,
        p_actor: userId,
        p_suggestion: id,
        p_action: action,
        p_account: null,
        p_new_account: null,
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

export function createContactsApi(deps: {
    readonly requireActor?: typeof requireRequestActor;
    readonly contactService?: ReturnType<typeof createContactsService>;
} = {}) {
    const requireActor = deps.requireActor ?? requireRequestActor;
    const service = deps.contactService ?? createContactsService();
    return createDomainRpcHandler('contacts', {
        getContacts: declareRpcOperation({ kind: 'read', schema: z.tuple([contactListInputSchema]),
            handler: async (input: { account_id: string }) => service.list(await requireActor(), input) }),
        createContact: declareRpcOperation({ kind: 'write', schema: z.tuple([contactCreateInputSchema]),
            handler: async (input: ContactCreateInput) => service.create(await requireActor(), input) }),
        updateContact: declareRpcOperation({ kind: 'write', schema: z.tuple([contactUpdateInputSchema]),
            handler: async (input: ContactUpdateInput) => service.update(await requireActor(), input) }),
        deleteContact: declareRpcOperation({ kind: 'write', schema: z.tuple([contactIdInputSchema]),
            handler: async (input: { account_id: string; id: string }) => service.remove(await requireActor(), input) }),
        getContactSuggestions, rejectContactSuggestion, ignoreContactForever,
    });
}
export const handleContactsApi = createContactsApi();
