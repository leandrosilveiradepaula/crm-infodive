import { and, eq, inArray, sql } from 'drizzle-orm';
import type { ActorTransaction } from '../db/actor';
import { commissionPayments } from '../db/schema';
import { appendAuditEvent } from './audit-events-repository';
import { centsToNumeric, numericToCents } from './money';

const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;

/** Frozen amount in cents by Order id, limited by RLS to the payments the actor may see. */
export async function listCommissionPayments(tx: ActorTransaction, orderIds: string[]): Promise<Map<string, number>> {
    if (!orderIds.length) return new Map();
    const rows = await tx.select({ orderId: commissionPayments.sales_order_id, amount: commissionPayments.amount })
        .from(commissionPayments)
        .where(and(eq(commissionPayments.organization_id, org), inArray(commissionPayments.sales_order_id, orderIds)));
    return new Map(rows.map((row) => [row.orderId, numericToCents(row.amount)]));
}

export async function insertCommissionPayment(
    tx: ActorTransaction,
    payment: { orderId: string; sellerId: string; amountCents: number },
): Promise<void> {
    // Explicit columns preserve the application's column grants.
    const { rows: [row] } = await tx.execute<{ id: string }>(sql`INSERT INTO ${commissionPayments} (sales_order_id, seller_id, amount)
        VALUES (${payment.orderId}, ${payment.sellerId}, ${centsToNumeric(payment.amountCents)}) RETURNING id`);
    await appendAuditEvent(tx, { action: 'commission.paid', entity: 'commission_payments', entity_id: row.id,
        before: null,
        after: { sales_order_id: payment.orderId, seller_id: payment.sellerId, amount_cents: payment.amountCents, currency: 'BRL' } });
}
