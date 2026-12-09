import { callDomainApi } from './rpc-client';
import type { Activity } from '@crm/back/contracts/activity';
import type { AiActivitySuggestion } from '@crm/back/contracts/ai-suggestion';

const ENDPOINT = '/api/crm/activities';

export interface ActivitySuggestionsWorkspace {
    suggestions: AiActivitySuggestion[];
    created: number;
    canManage: boolean;
    source: 'commercial_rules_v1';
}

export interface ActivitySuggestionResolution {
    success: true;
    id: string;
    status: 'accepted' | 'dismissed';
    activityId: string | null | undefined;
    replayed: boolean;
}

export async function getActivities(): Promise<Activity[]> {
    return callDomainApi<Activity[]>(ENDPOINT, 'getActivities');
}

export async function getDealsDropdown(): Promise<
    Array<{ id: string; title: string; company: string }>
> {
    return callDomainApi<Array<{ id: string; title: string; company: string }>>(
        ENDPOINT,
        'getDealsDropdown',
    );
}

export async function getAccountsDropdown(): Promise<Array<{ id: string; name: string }>> {
    return callDomainApi<Array<{ id: string; name: string }>>(ENDPOINT, 'getAccountsDropdown');
}

export async function createActivity(activity: Partial<Activity>): Promise<Activity> {
    return callDomainApi<Activity>(ENDPOINT, 'createActivity', [activity]);
}

export async function updateActivity(id: string, updates: Partial<Activity>): Promise<void> {
    await callDomainApi<null>(ENDPOINT, 'updateActivity', [id, updates]);
}

export async function deleteActivity(id: string): Promise<void> {
    await callDomainApi<null>(ENDPOINT, 'deleteActivity', [id]);
}

export async function getSuggestions(dealId?: string): Promise<ActivitySuggestionsWorkspace> {
    return callDomainApi<ActivitySuggestionsWorkspace>(
        ENDPOINT,
        'getSuggestions',
        dealId !== undefined ? [dealId] : [],
    );
}

export async function refreshSuggestions(dealId?: string): Promise<ActivitySuggestionsWorkspace> {
    return callDomainApi<ActivitySuggestionsWorkspace>(
        ENDPOINT,
        'refreshSuggestions',
        dealId !== undefined ? [dealId] : [],
    );
}

export async function acceptSuggestion(
    suggestionId: string,
): Promise<ActivitySuggestionResolution> {
    return callDomainApi<ActivitySuggestionResolution>(ENDPOINT, 'acceptSuggestion', [
        suggestionId,
    ]);
}

export async function dismissSuggestion(
    suggestionId: string,
): Promise<ActivitySuggestionResolution> {
    return callDomainApi<ActivitySuggestionResolution>(ENDPOINT, 'dismissSuggestion', [
        suggestionId,
    ]);
}
