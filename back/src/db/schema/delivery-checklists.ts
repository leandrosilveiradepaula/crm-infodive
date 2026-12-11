import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgPolicy, pgRole, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { DeliveryChecks, DeliveryStatus, DeliveryStep, DeliveryType } from '../../contracts/handover';
import { organizations } from './organizations';
import { profiles } from './profiles';
import { salesOrders } from './sales-orders';
import { storedFiles } from './stored-files';

const app = pgRole('crm_app').existing();
const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const user = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const editor = sql`EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = ${user}
    AND actor.organization_id = ${org} AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes'))`;

export const deliveryChecklists = pgTable('delivery_checklists', {
    id: uuid('id').defaultRandom().primaryKey(),
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    sales_order_id: uuid('sales_order_id').notNull().references(() => salesOrders.id, { onDelete: 'restrict' }),
    responsible_id: uuid('responsible_id').notNull().references(() => profiles.id, { onDelete: 'restrict' }),
    checklist: jsonb('checklist').$type<DeliveryChecks>().notNull(),
    steps: jsonb('steps').$type<DeliveryStep[]>(),
    status: text('status').$type<DeliveryStatus>().notNull().default('pending'),
    revision: integer('revision').notNull().default(1),
    completed_at: timestamp('completed_at', { withTimezone: true }),
    acceptance_term_file_id: uuid('acceptance_term_file_id').references(() => storedFiles.id, { onDelete: 'restrict' }),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, table => {
    // Parent visibility inherits the Order policy, including a seller's Opportunity ownership.
    const visible = sql`${table.organization_id} = ${org} AND EXISTS (
        SELECT 1 FROM public.sales_orders parent WHERE parent.id = ${table.sales_order_id} AND parent.organization_id = ${org})`;
    const responsible = sql`EXISTS (SELECT 1 FROM public.profiles assignee WHERE assignee.id = ${table.responsible_id}
        AND assignee.organization_id = ${org} AND assignee.status = 'active')`;
    const linkedTerm = sql`(${table.acceptance_term_file_id} IS NULL OR EXISTS (
        SELECT 1 FROM public.stored_files term WHERE term.id = ${table.acceptance_term_file_id}
        AND term.organization_id = ${org} AND term.entity_type = 'sales_order'
        AND term.entity_id = ${table.sales_order_id} AND term.category = 'acceptance_term'
        AND term.content_type = 'application/pdf' AND term.status = 'active'))`;
    return [
        uniqueIndex('delivery_checklists_order_unique').on(table.sales_order_id),
        index('delivery_checklists_responsible_idx').on(table.responsible_id),
        index('delivery_checklists_term_idx').on(table.acceptance_term_file_id),
        check('delivery_checklists_revision_check', sql`${table.revision} > 0`),
        check('delivery_checklists_status_check', sql`${table.status} IN ('pending', 'in_progress', 'completed')
            AND (${table.status} = 'completed') = (${table.completed_at} IS NOT NULL)`),
        pgPolicy('delivery_checklists_read', { for: 'select', to: app, using: visible }),
        pgPolicy('delivery_checklists_insert', { for: 'insert', to: app,
            withCheck: sql`${visible} AND ${editor} AND ${responsible} AND ${table.status} = 'pending'` }),
        pgPolicy('delivery_checklists_update', { for: 'update', to: app,
            using: sql`${visible} AND ${editor}`, withCheck: sql`${visible} AND ${editor} AND ${responsible} AND ${linkedTerm}` }),
    ];
});

export type DeliveryChecklistRow = typeof deliveryChecklists.$inferSelect;

export const deliveryChecklistTemplates = pgTable('delivery_checklist_templates', {
    organization_id: uuid('organization_id').notNull().default(org).references(() => organizations.id, { onDelete: 'restrict' }),
    sale_type: text('sale_type').$type<DeliveryType>().notNull(),
    labels: text('labels').array().notNull(),
    revision: integer('revision').notNull().default(1),
}, table => {
    const tenant = sql`${table.organization_id} = ${org}`;
    const admin = sql`EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = ${user}
        AND actor.organization_id = ${org} AND actor.status = 'active' AND actor.role = 'admin')`;
    return [
        primaryKey({ columns: [table.organization_id, table.sale_type] }),
        check('delivery_checklist_templates_type_check', sql`${table.sale_type} IN ('hardware', 'software', 'services')`),
        check('delivery_checklist_templates_labels_check', sql`cardinality(${table.labels}) BETWEEN 1 AND 30`),
        check('delivery_checklist_templates_revision_check', sql`${table.revision} > 0`),
        pgPolicy('delivery_checklist_templates_read', { for: 'select', to: app, using: sql`${tenant} AND ${editor}` }),
        pgPolicy('delivery_checklist_templates_insert', { for: 'insert', to: app, withCheck: sql`${tenant} AND ${admin}` }),
        pgPolicy('delivery_checklist_templates_update', { for: 'update', to: app,
            using: sql`${tenant} AND ${admin}`, withCheck: sql`${tenant} AND ${admin}` }),
    ];
});
