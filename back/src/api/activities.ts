import type { Actor } from "../db/actor";
import { activityDropdownArgsSchema, activityIdArgsSchema, activityListArgsSchema, createActivityArgsSchema, updateActivityArgsSchema,
    type CreateActivityInput, type UpdateActivityInput } from "../contracts/activity";
import { requireRequestActor } from "../lib/request-actor";
import { createActivityService } from "../services/ActivityService";
import { createDomainRpcHandler, declareRpcOperation } from "./rpc-handler";

export function createActivitiesApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createActivityService> } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createActivityService();
    return createDomainRpcHandler("activities", {
        getActivities: declareRpcOperation({ kind: "read", schema: activityListArgsSchema,
            handler: async (dealId?: string) => service.list(await requestActor(), { dealId }) }),
        getActivityLinks: declareRpcOperation({ kind: "read", schema: activityDropdownArgsSchema,
            handler: async () => service.links(await requestActor()) }),
        createActivity: declareRpcOperation({ kind: "write", schema: createActivityArgsSchema,
            handler: async (input: CreateActivityInput) => service.create(await requestActor(), input) }),
        updateActivity: declareRpcOperation({ kind: "write", schema: updateActivityArgsSchema,
            handler: async (id: string, input: UpdateActivityInput) => service.update(await requestActor(), id, input) }),
        deleteActivity: declareRpcOperation({ kind: "write", schema: activityIdArgsSchema,
            handler: async (id: string) => service.remove(await requestActor(), id) }),
        getSuggestions: declareRpcOperation({ kind: "read", schema: activityListArgsSchema,
            handler: async (dealId?: string) => service.reminders(await requestActor(), dealId) }),
        refreshSuggestions: declareRpcOperation({ kind: "write", schema: activityListArgsSchema,
            handler: async (dealId?: string) => service.reminders(await requestActor(), dealId, true) }),
        acceptSuggestion: declareRpcOperation({ kind: "write", schema: activityIdArgsSchema,
            handler: async (id: string) => service.decide(await requestActor(), id, "accepted") }),
        dismissSuggestion: declareRpcOperation({ kind: "write", schema: activityIdArgsSchema,
            handler: async (id: string) => service.decide(await requestActor(), id, "dismissed") }),
    });
}

export const handleActivitiesApi = createActivitiesApi();
