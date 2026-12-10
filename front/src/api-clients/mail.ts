import type {
    ContactSuggestionsRefreshResult,
    ListMailMessagesInput,
    MailConnectionStart,
    MailDisconnectResult,
    MailMessage,
    MailPage,
    SendMailInput,
    SendMailResult,
} from '@crm/back/contracts/mail';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/mail';
export const connectMailbox = () => callDomainApi<MailConnectionStart>(ENDPOINT, 'connect');
export const disconnectMailbox = () => callDomainApi<MailDisconnectResult>(ENDPOINT, 'disconnect');
export const listMailMessages = (input: ListMailMessagesInput) => callDomainApi<MailPage>(ENDPOINT, 'listMessages', [input]);
export const getMailMessage = (id: string) => callDomainApi<MailMessage>(ENDPOINT, 'getMessage', [id]);
export const sendMail = (input: SendMailInput, idempotencyKey: string) =>
    callDomainApi<SendMailResult>(ENDPOINT, 'sendMessage', [input], { idempotencyKey });
export const refreshMailContactSuggestions = () =>
    callDomainApi<ContactSuggestionsRefreshResult>(ENDPOINT, 'refreshContactSuggestions');
