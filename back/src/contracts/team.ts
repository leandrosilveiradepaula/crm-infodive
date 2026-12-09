import { z } from 'zod';

export const teamRoleSchema = z.enum(['admin', 'vendedor', 'operacoes']);
export const teamMemberFieldsSchema = z.strictObject({
    name: z.string().trim().min(1).max(160),
    email: z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase()),
    role: teamRoleSchema,
});
export const updateTeamMemberInputSchema = teamMemberFieldsSchema.extend({ id: z.uuid() });
export const archiveTeamMemberInputSchema = z.strictObject({ id: z.uuid(), heirId: z.uuid() });
export const teamMemberSchema = teamMemberFieldsSchema.extend({
    id: z.uuid(), status: z.enum(['active', 'archived']),
    lastLoginAt: z.iso.datetime({ offset: true }).nullable(),
    canReceivePortfolio: z.boolean(),
});
export const teamListSchema = z.array(teamMemberSchema);
export const createTeamMemberArgsSchema = z.tuple([teamMemberFieldsSchema]);
export const updateTeamMemberArgsSchema = z.tuple([updateTeamMemberInputSchema]);
export const archiveTeamMemberArgsSchema = z.tuple([archiveTeamMemberInputSchema]);
export const listTeamArgsSchema = z.tuple([]);
export type TeamMemberFields = z.infer<typeof teamMemberFieldsSchema>;
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberInputSchema>;
export type ArchiveTeamMemberInput = z.infer<typeof archiveTeamMemberInputSchema>;
export type TeamMember = z.infer<typeof teamMemberSchema>;
