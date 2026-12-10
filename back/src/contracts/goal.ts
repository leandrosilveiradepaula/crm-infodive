export interface QuarterlyGoals {
    q1: number;
    q2: number;
    q3: number;
    q4: number;
}

export interface CommissionRate {
    base: number;
    new: number;
}

export interface CommissionRules {
    hardware: CommissionRate;
    software: CommissionRate;
    services: CommissionRate;
}

export interface UserGoalData {
    user_id: string;
    name?: string;
    role?: string;
    avatar?: string;
    monthly_goal: number;
    yearly_goal: number;
    quarterly_goals: QuarterlyGoals;
    commission_rules: CommissionRules;
}
