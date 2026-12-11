import { createAdminClient } from '../lib/supabase/admin';
import { logOperationalError } from '../lib/operational-telemetry';
import { CrmApiError } from '../contracts/api-rpc';
import { contactCreateInputSchema, contactIdInputSchema, contactListInputSchema, contactUpdateInputSchema, type ContactCreateInput } from '../contracts/contact';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { canAccessPermission, roleAllowsPermission } from '../domain/permission-matrix';
import { normalizeContactFields } from '../domain/contact-validation';
import { deleteContact, insertContact, listContacts, lockContactAccount, updateContact } from '../repositories/contacts-repository';

export class ContactService {
    /** Leitura Supabase preservada até a Story 6.1 portar seletores do funil para a base nova. */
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

}

export function createContactsService(deps: { readonly runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    function authorize(actor: Actor, action: 'read' | 'create' | 'edit' | 'delete') {
        if (!roleAllowsPermission(actor.role, `contacts:${action}`)) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
    }
    async function list(actor: Actor, input: unknown) {
        authorize(actor, 'read');
        const parsed = contactListInputSchema.safeParse(input);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        return runWithActor(actor, tx => listContacts(tx, parsed.data.account_id));
    }
    function prepareCreate(actor: Actor, input: unknown) {
        authorize(actor, 'create');
        const parsed = contactCreateInputSchema.safeParse(input);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        const normalized = normalizeContactFields(parsed.data);
        if (!normalized.ok) throw new CrmApiError('CRM_VALIDATION', normalized.reason);
        return normalized.value;
    }
    async function authorizeAccount(actor: Actor, tx: ActorTransaction, accountId: string, action: 'create' | 'edit' | 'delete') {
        const account = await lockContactAccount(tx, accountId);
        if (!canAccessPermission(actor, `contacts:${action}`, {
            organizationId: account.organization_id, ownerId: account.responsible_seller_id, hasLinks: false,
        })) throw new CrmApiError('CRM_FORBIDDEN');
    }
    async function insert(actor: Actor, tx: ActorTransaction, value: ContactCreateInput) {
        await authorizeAccount(actor, tx, value.account_id, 'create');
        return insertContact(tx, value);
    }
    async function create(actor: Actor, input: unknown) {
        const value = prepareCreate(actor, input);
        return runWithActor(actor, tx => insert(actor, tx, value));
    }
    /** For use cases that create a Contact inside their own transaction (AD-17). */
    async function createInTransaction(actor: Actor, tx: ActorTransaction, input: unknown) {
        return insert(actor, tx, prepareCreate(actor, input));
    }
    async function update(actor: Actor, input: unknown) {
        authorize(actor, 'edit');
        const parsed = contactUpdateInputSchema.safeParse(input);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        const normalized = normalizeContactFields(parsed.data);
        if (!normalized.ok) throw new CrmApiError('CRM_VALIDATION', normalized.reason);
        return runWithActor(actor, async tx => {
            await authorizeAccount(actor, tx, parsed.data.account_id, 'edit');
            return updateContact(tx, parsed.data.id, parsed.data.revision, normalized.value);
        });
    }
    async function remove(actor: Actor, input: unknown) {
        authorize(actor, 'delete');
        const parsed = contactIdInputSchema.safeParse(input);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        return runWithActor(actor, async tx => {
            await authorizeAccount(actor, tx, parsed.data.account_id, 'delete');
            await deleteContact(tx, parsed.data.account_id, parsed.data.id);
            return { id: parsed.data.id, deleted: true as const };
        });
    }
    return { list, create, createInTransaction, update, remove };
}
