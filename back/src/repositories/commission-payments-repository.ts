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
    const [row] = await tx.insert(commissionPayments).values({
        sales_order_id: payment.orderId, seller_id: payment.sellerId, amount: centsToNumeric(payment.amountCents),
    }).returning({ id: commissionPayments.id });
    await appendAuditEvent(tx, { action: 'commission.paid', entity: 'commission_payments', entity_id: row.id,
        before: null,
        after: { sales_order_id: payment.orderId, seller_id: payment.sellerId, amount_cents: payment.amountCents, currency: 'BRL' } });
}
