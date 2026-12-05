import type {
    Campaign,
    CommissionRules,
    QuarterlyGoals,
    Scenario,
    UserGoalData,
} from '@crm/back/contracts/goal';
import type { Deal } from '@crm/back/contracts/deal';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/goals';

export interface UserWithGoalSummary {
    id: string;
    name: string | null;
    email: string | null;
    role: string | null;
    avatar: string | undefined;
    monthly_goal: number | null;
    yearly_goal: number | null;
    quarterly_goals: QuarterlyGoals | null;
    commission_rules: CommissionRules | null;
    status: string | null;
}

export type CommissionDealRow = Deal & {
    customer?: { id: string; organization_id: string; name: string } | null;
};

export async function getUsersWithGoals(): Promise<UserWithGoalSummary[]> {
    return callDomainApi<UserWithGoalSummary[]>(ENDPOINT, 'getUsersWithGoals', []);
}

export async function updateUserGoals(
    userId: string,
    data: Partial<UserGoalData>,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateUserGoals', [userId, data]);
}

export async function getCampaigns(): Promise<Campaign[]> {
    return callDomainApi<Campaign[]>(ENDPOINT, 'getCampaigns', []);
}

export async function createCampaign(
    campaign: Partial<Campaign>,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'createCampaign', [campaign]);
}

export async function updateCampaign(
    id: string,
    updates: Partial<Campaign>,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateCampaign', [id, updates]);
}

export async function deleteCampaign(
    id: string,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'deleteCampaign', [id]);
}

export async function getScenarios(userId: string): Promise<Scenario[]> {
    return callDomainApi<Scenario[]>(ENDPOINT, 'getScenarios', [userId]);
}

export async function saveScenario(
    scenario: Partial<Scenario>,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'saveScenario', [scenario]);
}

export async function deleteScenario(
    id: string,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'deleteScenario', [id]);
}

export async function applyScenarioToGoals(
    scenarioId: string,
    customWeights?: { user_id: string; weight: number }[],
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'applyScenarioToGoals', [scenarioId, customWeights]);
}

export async function getCommissionDeals(): Promise<CommissionDealRow[]> {
    return callDomainApi<CommissionDealRow[]>(ENDPOINT, 'getCommissionDeals', []);
}

export async function updateDealCommissionStatus(
    dealId: string,
    updates: unknown,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateDealCommissionStatus', [dealId, updates]);
}
