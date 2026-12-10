import type {
    CommissionRules,
    QuarterlyGoals,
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

export async function getCommissionDeals(): Promise<CommissionDealRow[]> {
    return callDomainApi<CommissionDealRow[]>(ENDPOINT, 'getCommissionDeals', []);
}

export async function updateDealCommissionStatus(
    dealId: string,
    updates: unknown,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateDealCommissionStatus', [dealId, updates]);
}
