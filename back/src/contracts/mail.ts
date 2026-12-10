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
