import { z } from "zod";

export const createActivityMonitoringRuleSchema = z.strictObject({
    sellerId: z.uuid(),
    inactivityDays: z.number().int().min(1).max(365),
});

export const updateActivityMonitoringRuleArgsSchema = z.tuple([z.uuid(), z.strictObject({ inactivityDays: z.number().int().min(1).max(365) })]);
export const deleteActivityMonitoringRuleArgsSchema = z.tuple([z.uuid()]);
export const createActivityMonitoringRuleArgsSchema = z.tuple([createActivityMonitoringRuleSchema]);
export type CreateActivityMonitoringRule = z.infer<typeof createActivityMonitoringRuleSchema>;

export interface ActivityMonitoringWorkspace {
    sellers: { id: string; name: string }[];
    rules: { id: string; sellerId: string; sellerName: string; inactivityDays: number }[];
    alerts: { ruleId: string; dealId: string; dealTitle: string; sellerName: string; days: number }[];
}
