export const REMINDER_RULES = ["past_close_date", "stagnant_stage"] as const;
export type ReminderRule = typeof REMINDER_RULES[number];

export interface ActivityReminder {
    id: string;
    dealId: string;
    dealTitle: string;
    companyName: string;
    title: string;
    description: string;
    priority: "medium" | "high";
    suggestedDueDate: string;
    reasoning: string;
    expiresAt: string;
}

export interface ActivitySuggestionsWorkspace {
    suggestions: ActivityReminder[];
    created: number;
    canManage: boolean;
    source: "commercial_rules_v1";
}

export type ActivitySuggestionResolution = {
    success: true;
    id: string;
    status: "accepted" | "dismissed";
    activityId: string | null;
    replayed: boolean;
};
