import { createAdminClient } from '../lib/supabase/admin';
import { Contact } from '../contracts/contact';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { normalizeCasing, normalizePhone } from '../contracts/string-utils';
import { logOperationalError } from '../lib/operational-telemetry';

export class ContactService {
    static async getContacts(userId: string, organizationId: string) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('account_contacts')
            .select('*, account:accounts!account_contacts_account_id_fkey(name)')
            .eq('organization_id', organizationId)
            .order('name', { ascending: true });

        if (error) return { contacts: [], error: 'Não foi possível carregar os contatos.' };
        return { contacts: data as unknown as Contact[], error: null };
    }

    /**
     * Fetches all contacts for a given organization.
     * Optionally filters by account_id — returns all if no accountId provided.
     */
    static async getAccountContacts(userId: string, organizationId: string, accountId?: string | null) {
        const supabase = createAdminClient();

        let query = supabase
            .from('account_contacts')
            .select(`
                id, 
                account_id, 
                name, 
                email, 
                mobile_phone, 
                landline_phone, 
                role, 
                is_primary, 
                account:accounts(id, name)
            `)
            .eq('organization_id', organizationId)
            .order('name');

        if (accountId) {
            query = query.eq('account_id', accountId);
        }

        const { data, error } = await query;

        if (error) {
            logOperationalError('service.contact.fetch_account_contacts', error);
            return [];
        }
        return data || [];
    }

    private static async mutateContact(userId: string, organizationId: string, mode: 'create' | 'update' | 'delete', id: string | null, input: Partial<Contact>) {
        const fields = ['account_id', 'name', 'email', 'mobile_phone', 'landline_phone', 'role', 'linkedin', 'is_primary'] as const;
        const payload: Record<string, unknown> = Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]]));
        if (input.name !== undefined) payload.name = normalizeCasing(input.name, 'name');
        if (input.mobile_phone !== undefined) payload.mobile_phone = normalizePhone(input.mobile_phone);
        if (input.landline_phone !== undefined) payload.landline_phone = normalizePhone(input.landline_phone);
        if (input.account_id === '') payload.account_id = null;
        const { data, error } = await createAdminClient().rpc('crm_mutate_contact_atomic', {
            p_org: organizationId, p_actor: userId, p_mode: mode, p_id: id, p_fields: payload,
        });
        const contactRow = data?.contact && typeof data.contact === 'object' && !Array.isArray(data.contact)
            ? (data.contact as Record<string, unknown>)
            : null;
        if (error || data?.success !== true || typeof data.id !== 'string' || !data.id || (id && data.id !== id)
            || (mode !== 'delete' && (contactRow?.id !== data.id || contactRow?.organization_id !== organizationId))) {
            throw new Error(commercialRpcError(error, 'Gravação do contato não confirmada.'));
        }
        return { success: true as const, data: (contactRow ?? undefined) as Contact | undefined };
    }

    static async createContact(userId: string, organizationId: string, contact: Partial<Contact>) {
        try {
            return await this.mutateContact(userId, organizationId, 'create', null, contact);
        } catch (error) {
            return { success: false as const, error: error instanceof Error ? error.message : 'Não foi possível salvar o contato.' };
        }
    }

    static async updateContact(userId: string, id: string, organizationId: string, updates: Partial<Contact>) {
        return this.mutateContact(userId, organizationId, 'update', id, updates);
    }

    static async deleteContact(userId: string, id: string, organizationId: string) {
        return this.mutateContact(userId, organizationId, 'delete', id, {});
    }
}
