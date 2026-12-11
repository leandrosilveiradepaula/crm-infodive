import { callDomainApi } from './rpc-client';
import type { Activity, ActivityLinks, CreateActivityInput, UpdateActivityInput } from "@crm/back/contracts/activity";
import type { ActivityMonitoringWorkspace, CreateActivityMonitoringRule } from "@crm/back/contracts/activity-monitoring";
import type { ActivitySuggestionsWorkspace, ActivitySuggestionResolution } from "@crm/back/contracts/activity-reminder";

const ENDPOINT = '/api/crm/activities';

export async function getActivities(dealId?: string): Promise<Activity[]> {
    return callDomainApi<Activity[]>(ENDPOINT, "getActivities", dealId ? [dealId] : []);
}

export async function getActivityLinks(): Promise<ActivityLinks> {
    return callDomainApi<ActivityLinks>(ENDPOINT, "getActivityLinks");
}

export async function createActivity(activity: Partial<Activity> | CreateActivityInput): Promise<Activity> {
    const { title, description, type, status, priority, leadId, dealId, accountId, dueDate, dueTime, location } = activity;
    const personalReminder = 'personalReminder' in activity ? activity.personalReminder : undefined;
    return callDomainApi<Activity>(ENDPOINT, "createActivity", [{
        title, description, type, status, priority, leadId, dealId, accountId, dueDate, dueTime, location, personalReminder,
    }]);
}

export async function updateActivity(id: string, updates: UpdateActivityInput): Promise<void> {
    const { title, description, type, status, priority, leadId, dealId, accountId, dueDate, dueTime, location } = updates;
    await callDomainApi<Activity>(ENDPOINT, "updateActivity", [id, {
        title, description, type, status, priority, leadId, dealId, accountId, dueDate, dueTime, location,
    }]);
}

export async function deleteActivity(id: string): Promise<void> {
    await callDomainApi<null>(ENDPOINT, "deleteActivity", [id]);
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

export async function getActivityMonitoring(): Promise<ActivityMonitoringWorkspace> {
    return callDomainApi<ActivityMonitoringWorkspace>(ENDPOINT, 'getActivityMonitoring');
}

export async function createActivityMonitoring(input: CreateActivityMonitoringRule): Promise<{ id: string }> {
    return callDomainApi<{ id: string }>(ENDPOINT, 'createActivityMonitoring', [input]);
}

export async function updateActivityMonitoring(id: string, inactivityDays: number): Promise<void> {
    await callDomainApi<null>(ENDPOINT, 'updateActivityMonitoring', [id, { inactivityDays }]);
}

export async function deleteActivityMonitoring(id: string): Promise<void> {
    await callDomainApi<null>(ENDPOINT, 'deleteActivityMonitoring', [id]);
}
