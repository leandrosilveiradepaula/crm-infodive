import { createActivityMonitoringRuleSchema, updateActivityMonitoringRuleArgsSchema, deleteActivityMonitoringRuleArgsSchema, type ActivityMonitoringWorkspace } from "../contracts/activity-monitoring";
import { findAlertThresholds } from "../repositories/organizations-repository";
import { CrmApiError } from "../contracts/api-rpc";
import { createActivitySchema, updateActivitySchema, type Activity } from "../contracts/activity";
import type { ActivityReminder, ActivitySuggestionResolution } from "../contracts/activity-reminder";
import { ActorUnavailableError, withActor, type Actor, type ActorTransaction } from "../db/actor";
import type { ActivityReminderRow, ActivityRow } from "../db/schema";
import { commercialDate, getReminderRule, REMINDER_DURATION_MS, reminderContent } from "../domain/activity-reminder";
import { canReceivePortfolio } from "../domain/team-access";
import { hasDatabaseErrorCode } from "../lib/database-error";
import { requireActorPermission } from "../lib/server-authorization";
import * as repository from "../repositories/activity-repository";
import { appendAuditEvent } from "../repositories/audit-events-repository";

function projectActivity(row: ActivityRow): Activity {
    return {
        id: row.id, assignedTo: row.owner_id, leadId: row.lead_id ?? undefined, dealId: row.deal_id ?? undefined,
        accountId: row.account_id ?? undefined,
        title: row.title, description: row.description, type: row.type, priority: row.priority, status: row.status,
        dueDate: row.due_date ?? undefined, dueTime: row.due_time ?? undefined, location: row.location,
        createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
        completedAt: row.completed_at?.toISOString(), source: row.source,
    };
}

function activitySnapshot(activity: ActivityRow) {
    return {
        owner_id: activity.owner_id, lead_id: activity.lead_id, deal_id: activity.deal_id, account_id: activity.account_id,
        type: activity.type, status: activity.status, priority: activity.priority,
        due_date: activity.due_date, due_time: activity.due_time, source: activity.source,
        updated_at: activity.updated_at.toISOString(),
    };
}

export function auditActivity(tx: ActorTransaction, action: string, before: ActivityRow | null, after: ActivityRow | null, id: string) {
    return appendAuditEvent(tx, { action, entity: "activities", entity_id: id,
        before: before && activitySnapshot(before), after: after && activitySnapshot(after) });
}

async function requireLink(tx: ActorTransaction, leadId: string | null, dealId: string | null, accountId: string | null) {
    if ([leadId, dealId, accountId].filter(Boolean).length > 1) throw new CrmApiError("CRM_VALIDATION", "Escolha apenas um vínculo.");
    if (!await repository.linkExists(tx, leadId, dealId, accountId)) throw new CrmApiError("CRM_NOT_FOUND", "Vínculo não encontrado.");
}

function validatePersonalReminder(type: Activity["type"], dueDate: string | null | undefined, dealId: string | null, accountId: string | null) {
    if (type !== "task" || !dueDate || Boolean(dealId) === Boolean(accountId)) {
        throw new CrmApiError("CRM_VALIDATION", "Informe a data e vincule o lembrete a uma Conta ou Oportunidade.");
    }
}

type ReminderOpportunity = Awaited<ReturnType<typeof repository.reminderOpportunities>>[number];

function activeRule(entry: ReminderOpportunity, now: Date, stagnationDays: number) {
    return entry.ownerStatus === "active" && canReceivePortfolio(entry.ownerRole)
        ? getReminderRule(entry.deal, now, stagnationDays) : null;
}

function projectReminders(rows: ActivityReminderRow[], entries: ReminderOpportunity[], now: Date, stagnationDays: number): ActivityReminder[] {
    const deals = new Map(entries.map((entry) => [entry.deal.id, entry]));
    return rows.flatMap((row) => {
        const entry = deals.get(row.deal_id);
        if (!entry || entry.deal.owner_id !== row.owner_id || activeRule(entry, now, stagnationDays) !== row.rule) return [];
        return [{ id: row.id, dealId: row.deal_id, dealTitle: entry.deal.title, companyName: entry.deal.company,
            expiresAt: row.expires_at.toISOString(), suggestedDueDate: row.rule_day, ...reminderContent[row.rule] }];
    });
}

function reminderKey(dealId: string | null, ownerId: string) {
    return `${dealId}:${ownerId}`;
}

export function createActivityService(deps: { runWithActor?: typeof withActor; now?: () => Date } = {}) {
    const clock = deps.now ?? (() => new Date());
    async function run<T>(actor: Actor, work: (tx: ActorTransaction) => Promise<T>): Promise<T> {
        try {
            return await (deps.runWithActor ?? withActor)(actor, work);
        } catch (error) {
            if (error instanceof ActorUnavailableError) throw new CrmApiError("CRM_UNAUTHENTICATED");
            if (hasDatabaseErrorCode(error, "23503")) throw new CrmApiError("CRM_CONFLICT", "O vínculo da atividade mudou. Atualize e tente novamente.");
            if (hasDatabaseErrorCode(error, "42501")) throw new CrmApiError("CRM_FORBIDDEN");
            throw error;
        }
    }

    function authorize(actor: Actor, permission: "activities:read" | "activities:create" | "activities:edit" | "activities:delete", ownerId = actor.userId) {
        requireActorPermission(actor, permission, { organizationId: actor.organizationId, ownerId });
    }

    return {
        async list(actor: Actor, options: { dealId?: string; upcoming?: boolean } = {}) {
            authorize(actor, "activities:read");
            return run(actor, async (tx) => (await repository.listActivities(tx, options)).map(
                ({ activity, dealTitle, leadName, accountName, ownerName }) => ({
                    ...projectActivity(activity), dealTitle: dealTitle ?? undefined, leadName: leadName ?? undefined, accountName: accountName ?? undefined, ownerName,
                }),
            ));
        },

        async links(actor: Actor) {
            authorize(actor, "activities:read");
            return run(actor, async (tx) => {
                const [leads, opportunities, accounts] = await repository.listLinks(tx);
                return { leads, opportunities, accounts };
            });
        },

        async create(actor: Actor, input: unknown) {
            authorize(actor, "activities:create");
            const parsed = createActivitySchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError("CRM_VALIDATION");
            const { leadId = null, dealId = null, accountId = null, dueDate, dueTime, personalReminder, ...activity } = parsed.data;
            if (personalReminder) {
                requireActorPermission(actor, "activities:personal_reminder", { organizationId: actor.organizationId, ownerId: actor.userId });
                validatePersonalReminder(activity.type, dueDate, dealId, accountId);
            } else if (accountId) throw new CrmApiError("CRM_VALIDATION");
            return run(actor, async (tx) => {
                await requireLink(tx, leadId, dealId, accountId);
                const row = await repository.insertActivity(tx, {
                    ...activity, lead_id: leadId, deal_id: dealId, account_id: accountId, due_date: dueDate, due_time: dueTime,
                    source: personalReminder ? "personal_reminder" : undefined,
                    completed_at: activity.status === "completed" ? clock() : null,
                });
                await auditActivity(tx, "activity.created", null, row, row.id);
                return projectActivity(row);
            });
        },

        async update(actor: Actor, id: string, input: unknown) {
            authorize(actor, "activities:edit");
            const parsed = updateActivitySchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError("CRM_VALIDATION");
            return run(actor, async (tx) => {
                const previous = await repository.lockActivity(tx, id);
                if (!previous) throw new CrmApiError("CRM_NOT_FOUND");
                authorize(actor, "activities:edit", previous.owner_id);
                const { leadId, dealId, accountId, dueDate, dueTime, ...activity } = parsed.data;
                const nextLead = leadId === undefined ? previous.lead_id : leadId;
                const nextDeal = dealId === undefined ? previous.deal_id : dealId;
                const nextAccount = accountId === undefined ? previous.account_id : accountId;
                if (previous.source === "personal_reminder") {
                    requireActorPermission(actor, "activities:personal_reminder", { organizationId: actor.organizationId, ownerId: previous.owner_id });
                    if (previous.status === "completed") throw new CrmApiError("CRM_VALIDATION", "Lembrete concluído não pode ser editado.");
                    if (activity.status !== undefined && activity.status !== "completed") {
                        throw new CrmApiError("CRM_VALIDATION", "Lembrete só pode ser concluído.");
                    }
                    validatePersonalReminder(activity.type ?? previous.type, dueDate === undefined ? previous.due_date : dueDate, nextDeal, nextAccount);
                } else if (nextAccount) throw new CrmApiError("CRM_VALIDATION");
                if (nextLead !== previous.lead_id || nextDeal !== previous.deal_id || nextAccount !== previous.account_id) {
                    await requireLink(tx, nextLead, nextDeal, nextAccount);
                }
                const now = clock();
                const completedAt = activity.status === undefined ? undefined
                    : activity.status === "completed" ? previous.completed_at ?? now : null;
                const row = await repository.updateActivity(tx, id, { ...activity, lead_id: leadId, deal_id: dealId, account_id: accountId,
                    due_date: dueDate, due_time: dueTime, completed_at: completedAt, updated_at: now });
                if (!row) throw new CrmApiError("CRM_NOT_FOUND");
                await auditActivity(tx, "activity.updated", previous, row, id);
                return projectActivity(row);
            });
        },

        async remove(actor: Actor, id: string) {
            authorize(actor, "activities:delete");
            return run(actor, async (tx) => {
                const previous = await repository.lockActivity(tx, id);
                if (!previous) throw new CrmApiError("CRM_NOT_FOUND");
                authorize(actor, "activities:delete", previous.owner_id);
                if (previous.source === "personal_reminder") throw new CrmApiError("CRM_FORBIDDEN");
                if (!await repository.deleteActivity(tx, id)) throw new CrmApiError("CRM_NOT_FOUND");
                await auditActivity(tx, "activity.deleted", previous, null, id);
                return null;
            });
        },

        async monitoring(actor: Actor): Promise<ActivityMonitoringWorkspace> {
            requireActorPermission(actor, "activities:monitor", { organizationId: actor.organizationId });
            return run(actor, async (tx) => {
                const sellers = await repository.listMonitoringSellers(tx);
                const rules = await repository.listMonitoringRules(tx);
                const alerts = rules.length > 0 ? await repository.listMonitoringAlerts(tx, commercialDate(clock())) : [];
                return { sellers, rules, alerts };
            });
        },

        async createMonitoring(actor: Actor, input: unknown) {
            requireActorPermission(actor, "activities:monitor", { organizationId: actor.organizationId });
            const parsed = createActivityMonitoringRuleSchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError("CRM_VALIDATION");
            const { sellerId, inactivityDays } = parsed.data;
            return run(actor, async (tx) => {
                const id = await repository.insertMonitoringRule(tx, sellerId, inactivityDays);
                if (id === null) throw new CrmApiError("CRM_NOT_FOUND", "Vendedor ativo não encontrado.");
                if (!id) throw new CrmApiError("CRM_CONFLICT", "Já existe um monitoramento para este Vendedor.");
                await appendAuditEvent(tx, { action: "activity_monitoring.created", entity: "activity_monitoring_rules",
                    entity_id: id, before: null, after: { seller_id: sellerId, inactivity_days: inactivityDays } });
                return { id };
            });
        },

        async updateMonitoring(actor: Actor, id: string, input: unknown) {
            requireActorPermission(actor, "activities:monitor", { organizationId: actor.organizationId });
            const parsed = updateActivityMonitoringRuleArgsSchema.safeParse([id, input]);
            if (!parsed.success) throw new CrmApiError("CRM_VALIDATION");
            const days = parsed.data[1].inactivityDays;
            return run(actor, async (tx) => {
                const row = await repository.updateMonitoringRule(tx, id, days);
                if (!row) throw new CrmApiError("CRM_NOT_FOUND");
                await appendAuditEvent(tx, { action: "activity_monitoring.updated", entity: "activity_monitoring_rules",
                    entity_id: id, before: null, after: { seller_id: row.seller_id, inactivity_days: row.inactivity_days } });
                return null;
            });
        },

        async deleteMonitoring(actor: Actor, id: string) {
            requireActorPermission(actor, "activities:monitor", { organizationId: actor.organizationId });
            if (!deleteActivityMonitoringRuleArgsSchema.safeParse([id]).success) throw new CrmApiError("CRM_VALIDATION");
            return run(actor, async (tx) => {
                const row = await repository.deleteMonitoringRule(tx, id);
                if (!row) throw new CrmApiError("CRM_NOT_FOUND");
                await appendAuditEvent(tx, { action: "activity_monitoring.deleted", entity: "activity_monitoring_rules",
                    entity_id: id, before: { seller_id: row.seller_id, inactivity_days: row.inactivity_days }, after: null });
                return null;
            });
        },

        async reminders(actor: Actor, dealId?: string, refresh = false) {
            authorize(actor, "activities:read");
            if (refresh) authorize(actor, "activities:create");
            return run(actor, async (tx) => {
                const entries = await repository.reminderOpportunities(tx, dealId, refresh);
                if (refresh && entries.length > 500) {
                    throw new CrmApiError("CRM_VALIDATION", "Use a oportunidade para gerar lembretes quando houver mais de 500 oportunidades abertas.");
                }
                if (dealId && entries.length === 0) throw new CrmApiError("CRM_NOT_FOUND");
                const now = clock();
                const { opportunity_stagnation_days: stagnationDays } = await findAlertThresholds(tx);
                const pending = await repository.pendingReminders(tx, now, dealId);
                let created: ActivityReminderRow[] = [];
                if (refresh) {
                    const active = projectReminders(pending, entries, now, stagnationDays);
                    const activeIds = new Set(active.map(({ id }) => id));
                    const occupied = new Set(pending.filter(({ id }) => activeIds.has(id))
                        .map((row) => reminderKey(row.deal_id, row.owner_id)));
                    for (const open of await repository.openReminderActivities(tx, dealId)) occupied.add(reminderKey(open.dealId, open.ownerId));
                    const ruleDay = commercialDate(now);
                    const expiresAt = new Date(now.getTime() + REMINDER_DURATION_MS);
                    created = await repository.insertReminders(tx, entries.flatMap((entry) => {
                        const { deal } = entry;
                        const rule = activeRule(entry, now, stagnationDays);
                        return rule && !occupied.has(reminderKey(deal.id, deal.owner_id))
                            ? [{ owner_id: deal.owner_id, deal_id: deal.id, rule, rule_day: ruleDay, expires_at: expiresAt }] : [];
                    }));
                    for (const row of created) await appendAuditEvent(tx, {
                        action: "activity_reminder.created", entity: "activity_reminders", entity_id: row.id, before: null,
                        after: { owner_id: row.owner_id, deal_id: row.deal_id, rule: row.rule, expires_at: row.expires_at.toISOString() },
                    });
                }
                return {
                    suggestions: projectReminders([...pending, ...created], entries, now, stagnationDays),
                    created: created.length, canManage: true, source: "commercial_rules_v1" as const,
                };
            });
        },

        async decide(actor: Actor, id: string, status: "accepted" | "dismissed"): Promise<ActivitySuggestionResolution> {
            authorize(actor, "activities:create");
            return run(actor, async (tx) => {
                const initial = await repository.findReminder(tx, id);
                if (!initial) throw new CrmApiError("CRM_NOT_FOUND");
                const [entry] = await repository.reminderOpportunities(tx, initial.deal_id, true);
                if (!entry || entry.deal.owner_id !== initial.owner_id) throw new CrmApiError("CRM_CONFLICT", "O lembrete ficou desatualizado.");
                const row = await repository.findReminder(tx, id);
                if (!row) throw new CrmApiError("CRM_NOT_FOUND");
                authorize(actor, "activities:create", row.owner_id);
                if (row.status === status) return { success: true, id, status, activityId: row.activity_id, replayed: true };

                const now = clock();
                const { opportunity_stagnation_days: stagnationDays } = await findAlertThresholds(tx);
                if (row.status !== "pending" || row.expires_at <= now || activeRule(entry, now, stagnationDays) !== row.rule) {
                    throw new CrmApiError("CRM_CONFLICT", "Este lembrete expirou ou ficou desatualizado.");
                }

                let activityId: string | null = null;
                if (status === "accepted") {
                    const open = await repository.openReminderActivities(tx, row.deal_id);
                    if (open.some((activity) => activity.dealId === row.deal_id && activity.ownerId === row.owner_id)) {
                        throw new CrmApiError("CRM_CONFLICT", "Já existe uma atividade aberta para este lembrete.");
                    }
                    const { title, description, priority } = reminderContent[row.rule];
                    const activity = await repository.insertActivity(tx, { owner_id: row.owner_id, deal_id: row.deal_id,
                        title, description, priority, type: "task", source: "reminder", due_date: commercialDate(now) });
                    activityId = activity.id;
                    await auditActivity(tx, "activity.created", null, activity, activity.id);
                }
                if (!await repository.decideReminder(tx, id, status, activityId, now)) throw new CrmApiError("CRM_CONFLICT");
                await appendAuditEvent(tx, { action: `activity_reminder.${status}`, entity: "activity_reminders", entity_id: id,
                    before: { status: "pending" }, after: { status, activity_id: activityId } });
                return { success: true, id, status, activityId, replayed: false };
            });
        },
    };
}
