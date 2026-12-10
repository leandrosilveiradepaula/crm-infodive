import {
    contactSuggestionApprovalArgsSchema,
    contactSuggestionIdArgsSchema,
    contactSuggestionNoArgsSchema,
    type ContactSuggestionApproval,
} from '../contracts/contact-suggestion';
import type { Actor } from '../db/actor';
import type { ContactSuggestionService } from '../services/ContactSuggestionService';
import { declareRpcOperation } from './rpc-handler';

/** Served by `/api/crm/mail`, so the whole feature leaves with the mailbox (P6). */
export function contactSuggestionOperations(actor: () => Promise<Actor>, service: ContactSuggestionService) {
    return {
        getContactSuggestions: declareRpcOperation({
            kind: 'read', schema: contactSuggestionNoArgsSchema,
            handler: async () => service.list(await actor()),
        }),
        refreshContactSuggestions: declareRpcOperation({
            kind: 'write', schema: contactSuggestionNoArgsSchema,
            handler: async () => service.refresh(await actor()),
        }),
        approveContactSuggestion: declareRpcOperation({
            kind: 'write', schema: contactSuggestionApprovalArgsSchema,
            handler: async (input: ContactSuggestionApproval) => service.approve(await actor(), input),
        }),
        rejectContactSuggestion: declareRpcOperation({
            kind: 'write', schema: contactSuggestionIdArgsSchema,
            handler: async (id: string) => service.reject(await actor(), id),
        }),
        ignoreContactSender: declareRpcOperation({
            kind: 'write', schema: contactSuggestionIdArgsSchema,
            handler: async (id: string) => service.ignore(await actor(), id),
        }),
    };
}
