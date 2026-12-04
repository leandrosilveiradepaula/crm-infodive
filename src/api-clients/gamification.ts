import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/gamification';

export interface Badge {
    id: string;
    name: string;
    description: string;
    icon: string;
}

export interface UserScore {
    user_id: string;
    total_score: number;
    deals_won_count: number;
    revenue_generated: number;
    current_streak: number;
    user?: { name: string; email: string };
    badges?: Badge[];
}

export async function getLeaderboard(): Promise<UserScore[]> {
    return callDomainApi<UserScore[]>(ENDPOINT, 'getLeaderboard', []);
}
