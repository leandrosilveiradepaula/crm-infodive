import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';
import { z } from 'zod';
import { contactCreateInputSchema, contactIdInputSchema, contactListInputSchema, contactUpdateInputSchema, type ContactCreateInput, type ContactUpdateInput } from '../contracts/contact';
import { createContactsService } from '../services/ContactService';
import { requireRequestActor } from '../lib/request-actor';

export function createContactsApi(deps: {
    readonly requireActor?: typeof requireRequestActor;
    readonly contactService?: ReturnType<typeof createContactsService>;
} = {}) {
    const requireActor = deps.requireActor ?? requireRequestActor;
    const service = deps.contactService ?? createContactsService();
    return createDomainRpcHandler('contacts', {
        getContacts: declareRpcOperation({ kind: 'read', schema: z.tuple([contactListInputSchema]),
            handler: async (input: { account_id: string }) => service.list(await requireActor(), input) }),
        getContactDirectory: declareRpcOperation({ kind: 'read', schema: z.tuple([]),
            handler: async () => service.listDirectory(await requireActor()) }),
        createContact: declareRpcOperation({ kind: 'write', schema: z.tuple([contactCreateInputSchema]),
            handler: async (input: ContactCreateInput) => service.create(await requireActor(), input) }),
        updateContact: declareRpcOperation({ kind: 'write', schema: z.tuple([contactUpdateInputSchema]),
            handler: async (input: ContactUpdateInput) => service.update(await requireActor(), input) }),
        deleteContact: declareRpcOperation({ kind: 'write', schema: z.tuple([contactIdInputSchema]),
            handler: async (input: { account_id: string; id: string }) => service.remove(await requireActor(), input) }),
    });
}
export const handleContactsApi = createContactsApi();
