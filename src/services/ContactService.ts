import { createAdminClient } from '@/lib/supabase/admin';
import type { Contact } from '@/types/contact';
import { commercialRpcError, readCommercialRows } from '../lib/commercial-rpc-errors';
import { normalizeCasing, normalizePhone } from '@/lib/string-utils';

type LinkedContactRow = Omit<Contact, 'account_id' | 'account'> & {
    account_id: string | null;
    account: Pick<NonNullable<Contact['account']>, 'id' | 'name'> | null;
};

type ContactOptionRow = Pick<LinkedContactRow,
    'id' | 'account_id' | 'name' | 'email' | 'mobile_phone' | 'landline_phone' | 'role' | 'is_primary'
> & { account: NonNullable<Contact['account']> | null };

function hasConsistentAccount(contact: Pick<LinkedContactRow, 'account_id' | 'account'>): boolean {
    if (contact.account_id == null) return contact.account == null;
    return contact.account != null && contact.account.id === contact.account_id;
}

class ContactServiceMutationError extends Error {}
export class ContactService {
    static async getContacts(userId: string, organizationId: string) {
        const query = createAdminClient().from('account_contacts')
            .select('*, account:accounts!account_contacts_account_id_fkey(id, name)')
            .eq('organization_id', organizationId)
            .eq('account.organization_id', organizationId)
            .order('name').order('id');

        try {
            const contacts = await readCommercialRows<LinkedContactRow>(
                (from, to) => query.range(from, to).overrideTypes<LinkedContactRow[], { merge: false }>(),
                'Não foi possível carregar os contatos.',
            );
            return { contacts: contacts.filter(hasConsistentAccount) as unknown as Contact[], error: null };
        } catch {
            return { contacts: [], error: 'Não foi possível carregar os contatos.' };
        }
    }

    /**
     * Fetches all contacts for a given organization.
     * Optionally filters by account_id — returns all if no accountId provided.
     */
    static async getAccountContacts(userId: string, organizationId: string, accountId?: string | null) {
        let query = createAdminClient().from('account_contacts')
            .select('id, account_id, name, email, mobile_phone, landline_phone, role, is_primary, account:accounts!account_contacts_account_id_fkey(id, name)')
            .eq('organization_id', organizationId)
            .eq('account.organization_id', organizationId)
            .order('name').order('id');
        if (accountId) query = query.eq('account_id', accountId);

        const contacts = await readCommercialRows<ContactOptionRow>(
            (from, to) => query.range(from, to).overrideTypes<ContactOptionRow[], { merge: false }>(),
            'Não foi possível carregar os contatos da empresa.',
        );
        return contacts.filter(contact => hasConsistentAccount(contact) && (!accountId || contact.account_id === accountId));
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
        if (error || data?.success !== true || !data.id || (id && data.id !== id)
            || (mode !== 'delete' && (data.contact?.id !== data.id || data.contact?.organization_id !== organizationId))) {
            throw new ContactServiceMutationError(commercialRpcError(error, 'Gravação do contato não confirmada.'));
        }
        return { success: true as const, data: data.contact as Contact | undefined };
    }

    static async createContact(userId: string, organizationId: string, contact: Partial<Contact>) {
        try {
            return await this.mutateContact(userId, organizationId, 'create', null, contact);
        } catch (error) {
            return { success: false as const, error: error instanceof ContactServiceMutationError ? error.message : 'Não foi possível salvar o contato.' };
        }
    }

    static async updateContact(userId: string, id: string, organizationId: string, updates: Partial<Contact>) {
        return this.mutateContact(userId, organizationId, 'update', id, updates);
    }

    static async deleteContact(userId: string, id: string, organizationId: string) {
        return this.mutateContact(userId, organizationId, 'delete', id, {});
    }
}
