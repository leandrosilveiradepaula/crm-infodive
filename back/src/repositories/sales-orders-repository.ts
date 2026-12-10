import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { WonOpportunity } from '../contracts/opportunity';
import type { OpportunityItemRecord } from '../contracts/opportunity-item';
import type { ManualOrderInput, OrderInstallmentRecord, OrderItemRecord, OrderStatus } from '../contracts/order';
import type { ActorTransaction } from '../db/actor';
import { accounts, opportunities, profiles, salesOrderItems, salesOrders, type SalesOrderRow } from '../db/schema';
import type { ClosingOrder } from '../domain/opportunity-closing';
import { appendAuditEvent } from './audit-events-repository';
import { centsToNumeric, numericToCents } from './money';

const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;

export type StoredOrder = SalesOrderRow & {
    deal_title: string | null;
    customer_name: string | null;
    seller_name: string | null;
    items: OrderItemRecord[];
    installments: OrderInstallmentRecord[];
};

/** RLS limits the rows: a seller only gets the Orders of their own Opportunities. */
export async function listOrders(tx: ActorTransaction, filter: { id?: string; dealId?: string } = {}): Promise<StoredOrder[]> {
    const rows = await tx.select({
        order: salesOrders,
        deal_title: opportunities.title,
        deal_company: opportunities.company,
        account_name: accounts.name,
        seller_name: profiles.name,
    }).from(salesOrders)
        .leftJoin(opportunities, and(eq(opportunities.id, salesOrders.deal_id), eq(opportunities.organization_id, org)))
        .leftJoin(accounts, and(eq(accounts.id, opportunities.account_id), eq(accounts.organization_id, org)))
        .leftJoin(profiles, and(eq(profiles.id, opportunities.owner_id), eq(profiles.organization_id, org)))
        .where(and(eq(salesOrders.organization_id, org),
            filter.id ? eq(salesOrders.id, filter.id) : undefined,
            filter.dealId ? eq(salesOrders.deal_id, filter.dealId) : undefined))
        .orderBy(desc(salesOrders.created_at), asc(salesOrders.id));
    if (!rows.length) return [];
    const items = await tx.select().from(salesOrderItems)
        .where(and(eq(salesOrderItems.organization_id, org), inArray(salesOrderItems.sales_order_id, rows.map(row => row.order.id))))
        .orderBy(asc(salesOrderItems.position), asc(salesOrderItems.id));
    const itemsByOrder = Map.groupBy(items, item => item.sales_order_id);
    return rows.map(row => ({
        ...row.order,
        deal_title: row.deal_title,
        customer_name: row.account_name ?? row.deal_company,
        seller_name: row.seller_name,
        items: (itemsByOrder.get(row.order.id) ?? []).map(item => ({
            id: item.id, sku: item.sku, name: item.name, quantity: item.quantity,
            unit_price_cents: numericToCents(item.unit_price),
        })),
        // Installments get their table with the invoice (Story 8.2).
        installments: [],
    }));
}

export async function lockOrder(tx: ActorTransaction, id: string): Promise<SalesOrderRow | undefined> {
    const [row] = await tx.select().from(salesOrders)
        .where(and(eq(salesOrders.organization_id, org), eq(salesOrders.id, id))).for('update');
    return row;
}

/** AD-18: the update only applies while the Order is still where the caller saw it. */
export async function updateOrderStatus(tx: ActorTransaction, previous: SalesOrderRow, status: OrderStatus, now: Date): Promise<boolean> {
    const [row] = await tx.update(salesOrders).set({
        status,
        revision: previous.revision + 1,
        updated_at: now,
        ...(status === 'nf_emitida' ? { billed_at: now } : {}),
        ...(status === 'entregue' ? { delivered_at: now } : {}),
    }).where(and(eq(salesOrders.organization_id, org), eq(salesOrders.id, previous.id),
        eq(salesOrders.status, previous.status), eq(salesOrders.revision, previous.revision)))
        .returning({ id: salesOrders.id });
    if (!row) return false;
    await appendAuditEvent(tx, { action: 'order.status_changed', entity: 'sales_orders', entity_id: previous.id,
        before: { status: previous.status, revision: previous.revision },
        after: { status, revision: previous.revision + 1 } });
    return true;
}

export async function insertManualOrder(tx: ActorTransaction, order: ManualOrderInput, totalCents: number): Promise<string> {
    const { rows: [row] } = await tx.execute<{ id: string }>(sql`INSERT INTO ${salesOrders} (deal_id, distributor_id, billing_entity, total, is_manual)
        VALUES (${order.deal_id}, ${order.distributor_id}, ${order.billing_entity}, ${centsToNumeric(totalCents)}::numeric, true)
        RETURNING id`);
    const items = order.items.map((item, position) => sql`(${row.id}, ${item.sku}, ${item.name}, ${item.quantity}, 'one_time', false,
        ${centsToNumeric(item.unit_price_cents)}::numeric, ${centsToNumeric(item.unit_cost_cents)}::numeric, ${position})`);
    await tx.execute(sql`INSERT INTO ${salesOrderItems}
        (sales_order_id, sku, name, quantity, pricing_model, is_optional, unit_price, unit_cost, position)
        VALUES ${sql.join(items, sql`, `)}`);
    await appendAuditEvent(tx, { action: 'order.created_manually', entity: 'sales_orders', entity_id: row.id, before: null,
        after: { deal_id: order.deal_id, distributor_id: order.distributor_id, billing_entity: order.billing_entity,
            total_cents: totalCents, item_count: order.items.length } });
    return row.id;
}

export async function deleteOrder(tx: ActorTransaction, order: SalesOrderRow): Promise<boolean> {
    await tx.delete(salesOrderItems)
        .where(and(eq(salesOrderItems.organization_id, org), eq(salesOrderItems.sales_order_id, order.id)));
    const [row] = await tx.delete(salesOrders)
        .where(and(eq(salesOrders.organization_id, org), eq(salesOrders.id, order.id), eq(salesOrders.revision, order.revision)))
        .returning({ id: salesOrders.id });
    if (!row) return false;
    await appendAuditEvent(tx, { action: 'order.deleted', entity: 'sales_orders', entity_id: order.id,
        before: { deal_id: order.deal_id, status: order.status, total_cents: numericToCents(order.total) }, after: null });
    return true;
}

/** Writes one closing Order with the snapshot of its Items and its audit event. */
export async function insertClosingOrder(
    tx: ActorTransaction,
    dealId: string,
    order: ClosingOrder<OpportunityItemRecord>,
): Promise<WonOpportunity['orders'][number]> {
    // Explicit columns keep the column grants: organization, author and status come from DEFAULTs.
    const { rows: [row] } = await tx.execute<SalesOrderRow>(sql`INSERT INTO ${salesOrders} (deal_id, distributor_id, billing_entity, total)
        VALUES (${dealId}, ${order.distributor_id}, ${order.billing_entity}, ${centsToNumeric(order.total_cents)}::numeric)
        RETURNING *`);
    const items = order.items.map((item, position) => sql`(${row.id}, ${item.id}, ${item.product_id ?? null}, ${item.sku ?? null},
        ${item.name}, ${item.quantity}, ${item.pricing_model}, ${item.is_optional},
        ${centsToNumeric(item.unit_price_cents)}::numeric, ${centsToNumeric(item.effective_cost_cents)}::numeric,
        ${item.margin_bps}, ${position})`);
    const batchSize = 500;
    for (let offset = 0; offset < items.length; offset += batchSize) {
        await tx.execute(sql`INSERT INTO ${salesOrderItems}
            (sales_order_id, opportunity_item_id, product_id, sku, name, quantity, pricing_model, is_optional,
             unit_price, unit_cost, margin_bps, position)
            VALUES ${sql.join(items.slice(offset, offset + batchSize), sql`, `)}`);
    }
    const created = {
        id: row.id, distributor_id: order.distributor_id, billing_entity: order.billing_entity,
        status: row.status, total_cents: order.total_cents, item_count: order.items.length,
    };
    await appendAuditEvent(tx, { action: 'order.created', entity: 'sales_orders', entity_id: row.id,
        before: null, after: { ...created, deal_id: dealId } });
    return created;
}
