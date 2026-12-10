import { CrmApiError } from '../contracts/api-rpc';
import type {
    ContactSuggestion,
    ContactSuggestionApproval,
    ContactSuggestionResolution,
    ContactSuggestionsRefreshResult,
} from '../contracts/contact-suggestion';
import { withActor, type Actor } from '../db/actor';
import { suggestionSenders } from '../domain/contact-suggestion';
import { roleAllowsPermission } from '../domain/permission-matrix';
import {
    findKnownAddresses,
    insertSuggestions,
    listPendingSuggestions,
    lockPendingSuggestion,
    recordDecision,
} from '../repositories/contact-suggestions-repository';
import { createContactsService } from './ContactService';
import { createMailService, type MailService } from './MailService';

export interface ContactSuggestionDependencies {
    runWithActor?: typeof withActor;
    mailbox?: Pick<MailService, 'list'>;
    contacts?: Pick<ReturnType<typeof createContactsService>, 'createInTransaction'>;
}

/** FR-7. Depends on the mailbox (FR-33): if P6 removes it, this service leaves with it. */
export function createContactSuggestionService(deps: ContactSuggestionDependencies = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    const mailbox = deps.mailbox ?? createMailService();
    const contacts = deps.contacts ?? createContactsService();

    function authorize(actor: Actor): void {
        if (!roleAllowsPermission(actor.role, 'mail:read')) throw new CrmApiError('CRM_FORBIDDEN');
    }

    async function dismiss(actor: Actor, id: string, decision: 'rejected' | 'ignored'): Promise<ContactSuggestionResolution> {
        authorize(actor);
        return runWithActor(actor, async (tx) => {
            await recordDecision(tx, await lockPendingSuggestion(tx, id), decision);
            return { id, status: decision };
        });
    }

    return {
        async list(actor: Actor): Promise<ContactSuggestion[]> {
            authorize(actor);
            return runWithActor(actor, listPendingSuggestions);
        },

        /** Reads the newest inbox page on demand. Only sender name and address are kept. */
        async refresh(actor: Actor): Promise<ContactSuggestionsRefreshResult> {
            authorize(actor);
            const { emails, account } = await mailbox.list(actor, { folder: 'inbox' });
            const senders = suggestionSenders(emails.map((email) => email.sender), [account.email, account.userPrincipalName]);
            const created = await runWithActor(actor, async (tx) => {
                const known = await findKnownAddresses(tx, senders.map((sender) => sender.email));
                return insertSuggestions(tx, senders.filter((sender) => !known.has(sender.email)));
            });
            return { created, skipped: senders.length - created, processed: senders.length };
        },

        async approve(actor: Actor, { id, account_id }: ContactSuggestionApproval): Promise<ContactSuggestionResolution> {
            authorize(actor);
            if (!roleAllowsPermission(actor.role, 'contacts:create')) throw new CrmApiError('CRM_FORBIDDEN');
            return runWithActor(actor, async (tx) => {
                const suggestion = await lockPendingSuggestion(tx, id);
                if ((await findKnownAddresses(tx, [suggestion.email])).has(suggestion.email)) {
                    throw new CrmApiError('CRM_CONFLICT', 'Este endereço já é um Contato ou já foi decidido. Atualize a lista.');
                }
                await contacts.createInTransaction(actor, tx, { account_id, name: suggestion.name, email: suggestion.email });
                await recordDecision(tx, suggestion, 'approved');
                return { id, status: 'approved' };
            });
        },

        reject: (actor: Actor, id: string) => dismiss(actor, id, 'rejected'),
        ignore: (actor: Actor, id: string) => dismiss(actor, id, 'ignored'),
    };
}

export type ContactSuggestionService = ReturnType<typeof createContactSuggestionService>;
