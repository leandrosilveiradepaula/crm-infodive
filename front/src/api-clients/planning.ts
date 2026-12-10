import type { PlanningApply, PlanningApplyResult, PlanningCalculation, PlanningDistribution, PlanningDistributionRequest,
    PlanningPremises, PlanningScenario, PlanningScenarioCreate } from '@crm/back/contracts/planning';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/planning';
export const listPlanningScenarios = () => callDomainApi<PlanningScenario[]>(ENDPOINT, 'listScenarios');
export const calculatePlanning = (premises: PlanningPremises, compareScenarioId: string | null) =>
    callDomainApi<PlanningCalculation>(ENDPOINT, 'calculate', [premises, compareScenarioId]);
export const createPlanningScenario = (input: PlanningScenarioCreate) =>
    callDomainApi<PlanningScenario>(ENDPOINT, 'createScenario', [input]);
export const deletePlanningScenario = (id: string) => callDomainApi<{ id: string }>(ENDPOINT, 'deleteScenario', [id]);
export const previewPlanningDistribution = (input: PlanningDistributionRequest) =>
    callDomainApi<PlanningDistribution>(ENDPOINT, 'previewDistribution', [input]);
export const applyPlanningScenario = (input: PlanningApply, idempotencyKey: string) =>
    callDomainApi<PlanningApplyResult>(ENDPOINT, 'applyScenario', [input], { idempotencyKey });
