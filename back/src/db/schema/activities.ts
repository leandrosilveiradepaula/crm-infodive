import { sql, type SQLWrapper } from "drizzle-orm";
import { check, date, index, integer, pgPolicy, pgRole, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { ActivityPriority, ActivityStatus, ActivityType } from "../../contracts/activity";
import type { ReminderRule } from "../../contracts/activity-reminder";
import { organizations } from "./organizations";
import { profiles } from "./profiles";
import { accounts } from "./accounts";
import { leads } from "./leads";
import { opportunities } from "./opportunities";

const app = pgRole("crm_app").existing();
const organization = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const user = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;

function accessible(table: { organization_id: SQLWrapper; owner_id: SQLWrapper }) {
    return sql`${table.organization_id} = ${organization} AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = ${user} AND actor.organization_id = ${organization}
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND ${table.owner_id} = ${user}))
    )`;
}

export const activities = pgTable("activities", {
    id: uuid("id").defaultRandom().primaryKey(),
    organization_id: uuid("organization_id").notNull().default(organization).references(() => organizations.id, { onDelete: "restrict" }),
    owner_id: uuid("owner_id").notNull().default(user).references(() => profiles.id, { onDelete: "restrict" }),
    lead_id: uuid("lead_id").references(() => leads.id, { onDelete: "restrict" }),
    account_id: uuid("account_id").references(() => accounts.id, { onDelete: "restrict" }),
    deal_id: uuid("deal_id").references(() => opportunities.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    type: text("type").$type<ActivityType>().notNull(),
    priority: text("priority").$type<ActivityPriority>().notNull().default("medium"),
    status: text("status").$type<ActivityStatus>().notNull().default("pending"),
    due_date: date("due_date"),
    due_time: text("due_time"),
    location: text("location").notNull().default(""),
    source: text("source").$type<"manual" | "reminder" | "automation" | "personal_reminder">().notNull().default("manual"),
    // One automatic task per event; null for the activities people create.
    dedup_key: text("dedup_key"),
    completed_at: timestamp("completed_at", { withTimezone: true }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => {
    const scope = accessible(table);
    const ownerInOrganization = sql`EXISTS (SELECT 1 FROM public.profiles owner
        WHERE owner.id = ${table.owner_id} AND owner.organization_id = ${organization})`;
    const personalOwner = sql`${table.owner_id} = ${user} AND EXISTS (
        SELECT 1 FROM public.profiles actor WHERE actor.id = ${user}
          AND actor.organization_id = ${organization} AND actor.status = 'active' AND actor.role = 'vendedor'
    )`;
    const mayWrite = sql`${scope} AND (${table.source} <> 'personal_reminder' OR (${personalOwner}))`;
    return [
        index("activities_account_idx").on(table.account_id),
        index("activities_org_owner_due_idx").on(table.organization_id, table.owner_id, table.due_date),
        index("activities_deal_idx").on(table.deal_id),
        index("activities_lead_idx").on(table.lead_id),
        check("activities_single_link", sql`num_nonnulls(${table.lead_id}, ${table.deal_id}, ${table.account_id}) <= 1`),
        check("activities_title", sql`length(btrim(${table.title})) BETWEEN 1 AND 200`),
        check("activities_priority", sql`${table.priority} IN ('low', 'medium', 'high', 'urgent')`),
        check("activities_status", sql`${table.status} IN ('pending', 'in_progress', 'completed', 'cancelled')`),
        check("activities_type", sql`${table.type} IN ('task', 'meeting', 'call', 'email', 'note')`),
        check("activities_source", sql`${table.source} IN ('manual', 'reminder', 'automation', 'personal_reminder')`),
        check("activities_personal_reminder_fields", sql`
            (${table.source} = 'personal_reminder' AND ${table.due_date} IS NOT NULL AND ${table.type} = 'task'
                AND num_nonnulls(${table.account_id}, ${table.deal_id}) = 1)
            OR (${table.source} <> 'personal_reminder' AND ${table.account_id} IS NULL)`),
        unique("activities_dedup_key_unique").on(table.organization_id, table.dedup_key),
        pgPolicy("activities_read", { for: "select", to: app, using: scope }),
        pgPolicy("activities_insert", { for: "insert", to: app, withCheck: sql`${mayWrite} AND ${ownerInOrganization}` }),
        pgPolicy("activities_update", { for: "update", to: app, using: mayWrite, withCheck: mayWrite }),
        pgPolicy("activities_delete", { for: "delete", to: app, using: sql`${scope} AND ${table.source} <> 'personal_reminder'` }),
    ];
});

export const activityReminders = pgTable("activity_reminders", {
    id: uuid("id").defaultRandom().primaryKey(),
    organization_id: uuid("organization_id").notNull().default(organization).references(() => organizations.id, { onDelete: "restrict" }),
    owner_id: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "restrict" }),
    // Decision receipts survive deletion of the activity or opportunity.
    deal_id: uuid("deal_id").notNull(),
    activity_id: uuid("activity_id"),
    rule: text("rule").$type<ReminderRule>().notNull(),
    rule_day: date("rule_day").notNull(),
    status: text("status").$type<"pending" | "accepted" | "dismissed">().notNull().default("pending"),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => {
    const scope = accessible(table);
    const matchingDeal = sql`EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = ${table.deal_id}
        AND deal.organization_id = ${organization} AND deal.owner_id = ${table.owner_id})`;
    return [
        unique("activity_reminders_daily_unique").on(table.organization_id, table.deal_id, table.owner_id, table.rule_day, table.rule),
        index("activity_reminders_org_expiry_idx").on(table.organization_id, table.expires_at),
        check("activity_reminders_rule", sql`${table.rule} IN ('past_close_date', 'stagnant_stage')`),
        check("activity_reminders_decision", sql`(${table.status} IN ('pending', 'dismissed') AND ${table.activity_id} IS NULL)
            OR (${table.status} = 'accepted' AND ${table.activity_id} IS NOT NULL)`),
        pgPolicy("activity_reminders_read", { for: "select", to: app, using: scope }),
        pgPolicy("activity_reminders_insert", { for: "insert", to: app, withCheck: sql`${scope} AND ${matchingDeal} AND ${table.status} = 'pending'` }),
        pgPolicy("activity_reminders_decide", { for: "update", to: app,
            using: sql`${scope} AND ${table.status} = 'pending'`,
            withCheck: sql`${scope} AND ${matchingDeal} AND ${table.status} IN ('accepted', 'dismissed')` }),
    ];
});

export type ActivityRow = typeof activities.$inferSelect;
export type ActivityReminderRow = typeof activityReminders.$inferSelect;

export const activityMonitoringRules = pgTable("activity_monitoring_rules", {
    id: uuid("id").defaultRandom().primaryKey(),
    organization_id: uuid("organization_id").notNull().default(organization).references(() => organizations.id, { onDelete: "restrict" }),
    admin_id: uuid("admin_id").notNull().default(user).references(() => profiles.id, { onDelete: "restrict" }),
    seller_id: uuid("seller_id").notNull().references(() => profiles.id, { onDelete: "restrict" }),
    inactivity_days: integer("inactivity_days").notNull(),
}, (table) => {
    const adminScope = sql`${table.organization_id} = ${organization} AND ${table.admin_id} = ${user}
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = ${user}
            AND actor.organization_id = ${organization} AND actor.role = 'admin' AND actor.status = 'active')`;
    const activeSeller = sql`EXISTS (SELECT 1 FROM public.profiles seller WHERE seller.id = ${table.seller_id}
        AND seller.organization_id = ${organization} AND seller.role = 'vendedor' AND seller.status = 'active')`;
    return [
        unique("activity_monitoring_rules_admin_seller_unique").on(table.organization_id, table.admin_id, table.seller_id),
        check("activity_monitoring_rules_inactivity_days", sql`${table.inactivity_days} BETWEEN 1 AND 365`),
        pgPolicy("activity_monitoring_rules_read", { for: "select", to: app, using: adminScope }),
        pgPolicy("activity_monitoring_rules_insert", { for: "insert", to: app, withCheck: sql`${adminScope} AND ${activeSeller}` }),
        pgPolicy("activity_monitoring_rules_update", { for: "update", to: app, using: adminScope, withCheck: adminScope }),
        pgPolicy("activity_monitoring_rules_delete", { for: "delete", to: app, using: adminScope }),
    ];
});
