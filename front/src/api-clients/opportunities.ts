import type { CreateOpportunityInput, LoseOpportunityInput, OpportunityRecord, OpportunitySnapshot, OpportunityStageDefinition, UpdateOpportunityInput } from '@crm/back/contracts/opportunity';
import { callDomainApi } from './rpc-client';

const endpoint = '/api/crm/pipeline';
export const getOpportunities = (filters: { search?: string; quarters?: string[] } = {}) =>
    callDomainApi<OpportunitySnapshot>(endpoint, 'getOpportunities', [filters]);
export const getOpportunityStages = () => callDomainApi<OpportunityStageDefinition[]>(endpoint, 'getOpportunityStages');
export const createOpportunity = (input: CreateOpportunityInput) => callDomainApi<OpportunityRecord>(endpoint, 'createOpportunity', [input]);
export const updateOpportunity = (id: string, input: UpdateOpportunityInput) => callDomainApi<OpportunityRecord>(endpoint, 'updateOpportunity', [id, input]);
export const deleteOpportunity = (id: string, revision: number) => callDomainApi<{ id: string }>(endpoint, 'deleteOpportunity', [id, revision]);
export const loseOpportunity = (id: string, input: LoseOpportunityInput, idempotencyKey: string) =>
    callDomainApi<OpportunityRecord>(endpoint, 'loseOpportunity', [id, input], { idempotencyKey });
