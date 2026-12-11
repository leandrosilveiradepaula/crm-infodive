import { CrmApiError } from '../contracts/api-rpc';
import { contactCreateInputSchema, contactIdInputSchema, contactListInputSchema, contactUpdateInputSchema, type ContactCreateInput } from '../contracts/contact';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { canAccessPermission } from '../domain/permission-matrix';
import { normalizeContactFields } from '../domain/contact-validation';
import { deleteContact, insertContact, listContactDirectory, listContacts, lockContactAccount, updateContact } from '../repositories/contacts-repository';

export function createContactsService(deps: { readonly runWithActor?: typeof withActor } = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    function authorize(actor: Actor, action: 'read' | 'create' | 'edit' | 'delete') {
        if (!canAccessPermission(actor, `contacts:${action}`, { organizationId: actor.organizationId, hasLinks: false })) {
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
    async function insert(tx: ActorTransaction, value: ContactCreateInput) {
        await lockContactAccount(tx, value.account_id);
        return insertContact(tx, value);
    }
    async function create(actor: Actor, input: unknown) {
        const value = prepareCreate(actor, input);
        return runWithActor(actor, tx => insert(tx, value));
    }
    /** For use cases that create a Contact inside their own transaction (AD-17). */
    async function createInTransaction(actor: Actor, tx: ActorTransaction, input: unknown) {
        return insert(tx, prepareCreate(actor, input));
    }
    async function update(actor: Actor, input: unknown) {
        authorize(actor, 'edit');
        const parsed = contactUpdateInputSchema.safeParse(input);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        const normalized = normalizeContactFields(parsed.data);
        if (!normalized.ok) throw new CrmApiError('CRM_VALIDATION', normalized.reason);
        return runWithActor(actor, async tx => {
            await lockContactAccount(tx, parsed.data.account_id);
            return updateContact(tx, parsed.data.id, parsed.data.revision, normalized.value);
        });
    }
    async function remove(actor: Actor, input: unknown) {
        authorize(actor, 'delete');
        const parsed = contactIdInputSchema.safeParse(input);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        return runWithActor(actor, async tx => {
            await lockContactAccount(tx, parsed.data.account_id);
            await deleteContact(tx, parsed.data.account_id, parsed.data.id);
            return { id: parsed.data.id, deleted: true as const };
        });
    }
    async function listDirectory(actor: Actor) {
        authorize(actor, 'read');
        return runWithActor(actor, listContactDirectory);
    }
    return { list, listDirectory, create, createInTransaction, update, remove };
}
