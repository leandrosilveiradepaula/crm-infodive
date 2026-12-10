import type { MailConnectionStart, MailDisconnectResult } from '@crm/back/contracts/mail';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/mail';
export const connectMailbox = () => callDomainApi<MailConnectionStart>(ENDPOINT, 'connect');
export const disconnectMailbox = () => callDomainApi<MailDisconnectResult>(ENDPOINT, 'disconnect');
