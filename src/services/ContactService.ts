import { createAdminClient } from '@/lib/supabase/admin';
import type { Contact } from '@/types/contact';
import { commercialRpcError, readCommercialRows } from '../lib/commercial-rpc-errors';
import { normalizeCasing, normalizePhone } from '@/lib/string-utils';

type LinkedContactRow = Omit<Contact, 'account_id' | 'account'> & {
    account_id: string | null;
    account: Pick<NonNullable<Contact['account']>, 'name'> | null;
};

type ContactOptionRow = Pick<LinkedContactRow,
    'id' | 'account_id' | 'name' | 'email' | 'mobile_phone' | 'landline_phone' | 'role' | 'is_primary'
> & { account: NonNullable<Contact['account']> | null };

export class ContactService {
    static async getContacts(userId: string, organizationId: string) {
        const query = createAdminClient().from('account_contacts')
            .select('*, account:accounts!account_contacts_account_id_fkey(name)')
            .eq('organization_id', organizationId)
            .eq('account.organization_id', organizationId)
            .order('name').order('id')
            .overrideTypes<LinkedContactRow[], { merge: false }>();

        try {
            const contacts = await readCommercialRows<LinkedContactRow>(
                async (from, to) => query.range(from, to),
                'Não foi possível carregar os contatos.',
            );
            return { contacts: contacts.filter(contact => contact.account_id == null || contact.account) as unknown as Contact[], error: null };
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
            .order('name').order('id')
            .overrideTypes<ContactOptionRow[], { merge: false }>();
        if (accountId) query = query.eq('account_id', accountId);

        const contacts = await readCommercialRows<ContactOptionRow>(
            async (from, to) => query.range(from, to),
            'Não foi possível carregar os contatos da empresa.',
        );
        return contacts.filter(contact => contact.account_id == null || contact.account);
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
            throw new Error(commercialRpcError(error, 'Gravação do contato não confirmada.'));
        }
        return { success: true as const, data: data.contact as Contact | undefined };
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
