import { z } from 'zod';

/** Only the sender name and address are ever stored (FR-33, AD-14). */
export interface ContactSuggestion {
    id: string;
    name: string;
    email: string;
    created_at: string;
}

export type ContactSuggestionDecision = 'approved' | 'rejected' | 'ignored';

export interface ContactSuggestionsRefreshResult { created: number; skipped: number; processed: number; }
export interface ContactSuggestionResolution { id: string; status: ContactSuggestionDecision; }

export const contactSuggestionNoArgsSchema = z.tuple([]);
export const contactSuggestionIdArgsSchema = z.tuple([z.uuid()]);
export const contactSuggestionApprovalSchema = z.strictObject({ id: z.uuid(), account_id: z.uuid() });
export const contactSuggestionApprovalArgsSchema = z.tuple([contactSuggestionApprovalSchema]);
export type ContactSuggestionApproval = z.infer<typeof contactSuggestionApprovalSchema>;
