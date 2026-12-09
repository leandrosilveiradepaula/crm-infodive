import { z } from 'zod';

const teamRoleSchema = z.enum(['admin', 'vendedor', 'operacoes']);
export const organizationTeamMemberSchema = z.strictObject({
    id: z.uuid(), name: z.string(), email: z.email(), role: teamRoleSchema, roles: z.array(teamRoleSchema),
    status: z.enum(['active', 'inactive']), lastLogin: z.iso.datetime({ offset: true }).nullable(), avatar: z.string(),
});
export type OrganizationTeamMember = z.infer<typeof organizationTeamMemberSchema>;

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

export interface UserProfile extends OrganizationTeamMember {
    phone?: string;
    monthly_goal?: number;
    yearly_goal?: number;
    quarterly_goals?: QuarterlyGoals;
    commission_rate?: number;
    commission_rules?: CommissionRules;
}
