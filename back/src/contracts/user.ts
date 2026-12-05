export interface CommissionRules {
    hardware: { new: number; base: number };
    software: { new: number; base: number };
    services: { new: number; base: number };
    campaigns?: { id: string; name: string; value: number; value_absolute?: number }[];
}

export interface QuarterlyGoals {
    q1: number;
    q2: number;
    q3: number;
    q4: number;
}

export interface UserProfile {
    id: string;
    name: string;
    email: string;
    phone?: string;
    role: 'admin' | 'manager' | 'sales' | 'support';
    roles: ('admin' | 'manager' | 'sales' | 'support')[];
    status: 'active' | 'inactive';
    lastLogin: string;
    avatar: string;
    monthly_goal?: number;
    yearly_goal?: number;
    quarterly_goals?: QuarterlyGoals;
    commission_rate?: number;
    commission_rules?: CommissionRules;
}
