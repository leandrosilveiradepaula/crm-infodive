import type {
    CommissionRules,
    QuarterlyGoals,
    UserGoalData,
} from '@crm/back/contracts/goal';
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

export async function getUsersWithGoals(): Promise<UserWithGoalSummary[]> {
    return callDomainApi<UserWithGoalSummary[]>(ENDPOINT, 'getUsersWithGoals', []);
}

export async function updateUserGoals(
    userId: string,
    data: Partial<UserGoalData>,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateUserGoals', [userId, data]);
}
