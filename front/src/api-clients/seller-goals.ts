import type { GoalSeller, SellerGoal, SellerGoalCreate, SellerGoalFilters, SellerGoalsSummary, SellerGoalsSummaryFilters,
    SellerGoalUpdate, SellerGoalWithProgress } from '@crm/back/contracts/seller-goals';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/seller-goals';
export const listSellerGoals = (filters: SellerGoalFilters = {}) => callDomainApi<SellerGoalWithProgress[]>(ENDPOINT, 'listGoals', [filters]);
export const getSellerGoalsSummary = (filters: SellerGoalsSummaryFilters) => callDomainApi<SellerGoalsSummary>(ENDPOINT, 'getGoalsSummary', [filters]);
export const listGoalSellers = () => callDomainApi<GoalSeller[]>(ENDPOINT, 'listSellers');
export const createSellerGoal = (input: SellerGoalCreate) => callDomainApi<SellerGoal>(ENDPOINT, 'createGoal', [input]);
export const updateSellerGoal = (id: string, input: SellerGoalUpdate) => callDomainApi<SellerGoal>(ENDPOINT, 'updateGoal', [id, input]);
export const deleteSellerGoal = (id: string, revision: number) => callDomainApi<{ id: string }>(ENDPOINT, 'deleteGoal', [id, revision]);
