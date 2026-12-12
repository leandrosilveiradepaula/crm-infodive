import { z } from 'zod';

export type ActivityType = 'task' | 'meeting' | 'call' | 'email' | 'note';
export type ActivityPriority = 'low' | 'medium' | 'high' | 'urgent';
export type ActivityStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export interface Activity {
    id: string;
    type: ActivityType;
    title: string;
    description?: string;
    status: ActivityStatus;
    priority: ActivityPriority;

    // Relacionamentos
    leadId?: string;
    leadName?: string;
    ownerName?: string;
    dealId?: string;
    accountId?: string;
    accountName?: string;
    dealTitle?: string; // Populated by join
    assignedTo: string; // User ID

    // Datas
    dueDate?: string;
    dueTime?: string;
    completedAt?: string;
    createdAt: string;
    updatedAt: string;

    // Metadados
    reminder?: number; // Minutos antes
    location?: string; // Para reuniões
    attendees?: string[]; // Para reuniões
    duration?: number; // Minutos

    // Resultado
    outcome?: string;
    nextSteps?: string;

    // Origem
    source?: 'manual' | 'reminder' | 'automation' | 'personal_reminder';
}

export interface ActivityFilter {
    type?: ActivityType[];
    status?: ActivityStatus[];
    priority?: ActivityPriority[];
    assignedTo?: string;
    dateRange?: {
        start: string;
        end: string;
    };
    searchTerm?: string;
}

export interface ActivityStats {
    total: number;
    pending: number;
    completed: number;
    overdue: number;
    today: number;
    thisWeek: number;
}

const editableActivitySchema = z.strictObject({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000).optional(),
    type: z.enum(["task", "meeting", "call", "email", "note"]),
    status: z.enum(["pending", "in_progress", "completed", "cancelled"]).optional(),
    priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
    leadId: z.uuid().nullable().optional(),
    dealId: z.uuid().nullable().optional(),
    accountId: z.uuid().nullable().optional(),
    dueDate: z.iso.date().nullable().optional(),
    dueTime: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/).nullable().optional(),
    location: z.string().trim().max(1000).optional(),
});
const singleLink = (value: { leadId?: string | null; dealId?: string | null; accountId?: string | null }) =>
    [value.leadId, value.dealId, value.accountId].filter(Boolean).length <= 1;
export const createActivitySchema = editableActivitySchema.extend({
    personalReminder: z.boolean().optional(),
}).refine(singleLink, "Escolha apenas um vínculo.");
export const updateActivitySchema = editableActivitySchema.partial().refine(singleLink, "Escolha apenas um vínculo.");
export type CreateActivityInput = z.infer<typeof createActivitySchema>;
export type UpdateActivityInput = z.infer<typeof updateActivitySchema>;
export const activityListArgsSchema = z.union([z.tuple([]), z.tuple([z.uuid()])]);
export const activityDropdownArgsSchema = z.tuple([]);
export const createActivityArgsSchema = z.tuple([createActivitySchema]);
export const updateActivityArgsSchema = z.tuple([z.uuid(), updateActivitySchema]);
export const activityIdArgsSchema = z.tuple([z.uuid()]);

export type ActivityLinkOption = { id: string; title: string };
export interface ActivityLinks { leads: ActivityLinkOption[]; opportunities: ActivityLinkOption[]; accounts?: ActivityLinkOption[]; }
