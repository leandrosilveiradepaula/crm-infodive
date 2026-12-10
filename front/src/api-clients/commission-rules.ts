import type { CommissionRule, CommissionRuleCreate, CommissionRuleUpdate } from '@crm/back/contracts/commission-rules';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/commission-rules';
export const getCommissionRules = (sellerId?: string) => callDomainApi<CommissionRule[]>(ENDPOINT, 'listRules', [sellerId ? { seller_id: sellerId } : {}]);
export const createCommissionRule = (input: CommissionRuleCreate) => callDomainApi<CommissionRule>(ENDPOINT, 'createRule', [input]);
export const updateCommissionRule = (id: string, input: CommissionRuleUpdate) => callDomainApi<CommissionRule>(ENDPOINT, 'updateRule', [id, input]);
export const deleteCommissionRule = (id: string, revision: number) => callDomainApi<{ id: string }>(ENDPOINT, 'deleteRule', [id, revision]);
