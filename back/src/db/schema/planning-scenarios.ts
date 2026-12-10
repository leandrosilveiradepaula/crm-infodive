import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgPolicy, pgRole, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { profiles } from './profiles';

const crmApp = pgRole('crm_app').existing();
const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const userId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const activeAdmin = sql`EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = ${userId}
    AND actor.organization_id = ${organizationId} AND actor.status = 'active' AND actor.role = 'admin')`;

/** A Scenario is personal: only the Admin who saved it reads, applies or deletes it. */
export const planningScenarios = pgTable('planning_scenarios', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').default(organizationId).notNull().references(() => organizations.id, { onDelete: 'restrict' }),
    owner_id: uuid('owner_id').default(userId).notNull().references(() => profiles.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    premises: jsonb('premises').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => {
    const own = sql`${table.organization_id} = ${organizationId} AND ${table.owner_id} = ${userId} AND ${activeAdmin}`;
    return [
        index('planning_scenarios_org_owner_idx').on(table.organization_id, table.owner_id),
        check('planning_scenarios_name_check', sql`length(btrim(${table.name})) BETWEEN 1 AND 200`),
        check('planning_scenarios_premises_check', sql`jsonb_typeof(${table.premises}) = 'object'`),
        pgPolicy('planning_scenarios_owner_read', { for: 'select', to: crmApp, using: own }),
        pgPolicy('planning_scenarios_owner_insert', { for: 'insert', to: crmApp, withCheck: own }),
        pgPolicy('planning_scenarios_owner_delete', { for: 'delete', to: crmApp, using: own }),
    ];
}).enableRLS();

export type PlanningScenarioRow = typeof planningScenarios.$inferSelect;
