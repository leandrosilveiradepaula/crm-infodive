import type { AuditQueryInput, AuditQueryResult, AuditFilterOptions } from '@crm/back/contracts/audit-query';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/audit';
export const getAuditEvents = (input: AuditQueryInput) => callDomainApi<AuditQueryResult>(ENDPOINT, 'listEvents', [input]);
export const getAuditFilterOptions = () => callDomainApi<AuditFilterOptions>(ENDPOINT, 'filterOptions', []);
