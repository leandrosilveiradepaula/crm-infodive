import { z } from 'zod';

export type MailFolder='inbox'|'sent'|'drafts'|'spam'|'trash';
export interface MailSummary {
    id:string;
    sender:{name:string;email:string;avatar:string};
    subject:string;
    preview:string;
    date:string;
    read:boolean;
    labels:string[];
    hasAttachment:boolean;
}
export interface MailMessage extends MailSummary {
    body:string;
    truncated:boolean;
}

export interface MailProfile {displayName:string;email:string|null;userPrincipalName:string|null;}

/** The user revokes the Microsoft consent there; the CRM only deletes its copy (AD-14). */
export const MAIL_REVOKE_URL = 'https://myapps.microsoft.com';

export interface MailConnectionStatus { connected: boolean; account: MailProfile | null; }
export interface MailConnectionStart { url: string; }
export interface MailDisconnectResult { disconnected: true; revokeUrl: string; }

/** `consent`: permissions refused; `identity`: another Microsoft account; `connection`: anything else. */
export type MailConnectionErrorReason = 'consent' | 'identity' | 'connection';
export const MAIL_CONNECTION_ERROR_MESSAGES: Readonly<Record<MailConnectionErrorReason, string>> = {
    consent: 'A conexão precisa das permissões de ler e enviar e-mail. Conecte de novo e aceite o pedido da Microsoft.',
    identity: 'Conecte a mesma conta Microsoft que você usa para entrar no CRM.',
    connection: 'Não foi possível concluir a conexão com a Microsoft. Tente novamente.',
};
export function isMailConnectionErrorReason(value: unknown): value is MailConnectionErrorReason {
    return typeof value === 'string' && Object.hasOwn(MAIL_CONNECTION_ERROR_MESSAGES, value);
}

export const mailNoArgsSchema = z.tuple([]);

export const listMailMessagesArgsSchema = z.tuple([z.strictObject({
    folder: z.enum(['inbox', 'sent', 'drafts', 'spam', 'trash']),
    /** Opaque value returned by the previous page. */
    cursor: z.string().min(1).max(16_000).optional(),
})]);
/** Graph ids are opaque base64; they never carry dots or query characters. */
export const getMailMessageArgsSchema = z.tuple([z.string().regex(/^[A-Za-z0-9_+=/-]{1,2048}$/)]);
export const sendMailInputSchema = z.strictObject({
    to: z.string().trim().max(320).regex(/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/),
    subject: z.string().max(998).refine((value) => value.trim().length > 0),
    body: z.string().max(100_000).refine((value) => value.trim().length > 0),
});
export const sendMailArgsSchema = z.tuple([sendMailInputSchema]);

export type ListMailMessagesInput = z.input<typeof listMailMessagesArgsSchema>[0];
export type SendMailInput = z.output<typeof sendMailInputSchema>;
export interface MailPage {
    emails: MailSummary[];
    hasMore: boolean;
    nextCursor: string | null;
    account: MailProfile;
}
export interface SendMailResult { accepted: true; deliveryConfirmed: false; }
export interface ContactSuggestionsRefreshResult { created: number; skipped: number; processed: number; }
