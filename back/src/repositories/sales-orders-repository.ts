import { sql } from 'drizzle-orm';
import type { WonOpportunity } from '../contracts/opportunity';
import type { OpportunityItemRecord } from '../contracts/opportunity-item';
import type { ActorTransaction } from '../db/actor';
import { salesOrderItems, salesOrders, type SalesOrderRow } from '../db/schema';
import type { ClosingOrder } from '../domain/opportunity-closing';
import { appendAuditEvent } from './audit-events-repository';
import { centsToNumeric } from './money';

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
