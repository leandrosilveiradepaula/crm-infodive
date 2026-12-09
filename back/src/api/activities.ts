import { createDomainRpcHandler } from './rpc-handler';
import type { Activity } from '../contracts/activity';
import { requireSessionContext } from '../lib/auth-server';
import { ActivityService } from '../services/ActivityService';
import { ActivityRecommendationsService } from '../services/ActivityRecommendationsService';

export async function getActivities() {
    const { userId, organizationId } = await requireSessionContext();
    return await ActivityService.getActivities(userId, organizationId);
}

export async function getDealsDropdown() {
    const { userId, organizationId } = await requireSessionContext();
    return await ActivityService.getDealsDropdown(userId, organizationId);
}

export async function getAccountsDropdown() {
    const { userId, organizationId } = await requireSessionContext();
    return await ActivityService.getAccountsDropdown(userId, organizationId);
}

export async function createActivity(activity: Partial<Activity>) {
    const { userId, organizationId } = await requireSessionContext();
    return await ActivityService.createActivity(userId, organizationId, activity);
}

export async function updateActivity(id: string, updates: Partial<Activity>) {
    const { userId, organizationId } = await requireSessionContext();
    await ActivityService.updateActivity(userId, id, organizationId, updates);
}

export async function deleteActivity(id: string) {
    const { userId, organizationId } = await requireSessionContext();
    await ActivityService.deleteActivity(userId, id, organizationId);
}

export async function getSuggestions(dealId?: string) {
    const { userId, organizationId } = await requireSessionContext();
    return ActivityRecommendationsService.workspace(userId, organizationId, dealId);
}

export async function refreshSuggestions(dealId?: string) {
    const { userId, organizationId } = await requireSessionContext();
    return ActivityRecommendationsService.workspace(userId, organizationId, dealId, true);
}

export async function acceptSuggestion(suggestionId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await ActivityRecommendationsService.acceptSuggestion(userId, organizationId, suggestionId);
}

export async function dismissSuggestion(suggestionId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await ActivityRecommendationsService.dismissSuggestion(userId, organizationId, suggestionId);
}

// Automatic activity creation belongs exclusively to the persisted deal runtime.

export const handleActivitiesApi = createDomainRpcHandler('activities', {
    getActivities,
    getDealsDropdown,
    getAccountsDropdown,
    createActivity,
    updateActivity,
    deleteActivity,
    getSuggestions,
    refreshSuggestions,
    acceptSuggestion,
    dismissSuggestion,
});
