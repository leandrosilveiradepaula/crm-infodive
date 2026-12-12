import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { OpportunityItemRecord } from '../contracts/opportunity-item';
import type { ActorTransaction } from '../db/actor';
import { accounts, opportunityItems, type OpportunityItemRow } from '../db/schema';
import { appendAuditEvent, appendAuditEvents } from './audit-events-repository';
import { centsToNumeric, numericToCents } from './money';

const org = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const byDeal = (dealId: string) => and(eq(opportunityItems.organization_id, org), eq(opportunityItems.deal_id, dealId));

function project(row: OpportunityItemRow): OpportunityItemRecord {
    const nullableCents = (value: string | null) => value === null ? null : numericToCents(value);
    return {
        id: row.id,
        ...(row.sku ? { sku: row.sku } : {}),
        ...(row.product_id ? { product_id: row.product_id } : {}),
        name: row.name, quantity: row.quantity, parent_id: row.parent_id, distributor_id: row.distributor_id,
        is_optional: row.is_optional, category: row.category, purchased: row.purchased, pricing_model: row.pricing_model, is_bid: row.is_bid, is_usd: row.cost_currency === 'USD',
        present_in_usd: row.present_in_usd, exchange_rate: row.exchange_rate, margin_bps: row.margin_bps,
        cost_cents: nullableCents(row.cost), usd_cost_cents: nullableCents(row.usd_cost),
        explicit_price_cents: nullableCents(row.explicit_price), effective_cost_cents: numericToCents(row.effective_cost),
        unit_price_cents: numericToCents(row.unit_price),
    };
}

type ItemValues = Omit<OpportunityItemRecord, 'id' | 'sku' | 'product_id' | 'purchased'>;

function dbValues(item: ItemValues) {
    const numeric = (value: number | null) => value === null ? null : centsToNumeric(value);
    const { cost_cents, usd_cost_cents, explicit_price_cents, effective_cost_cents, unit_price_cents, is_usd, ...fields } = item;
    return { ...fields, cost_currency: is_usd ? 'USD' as const : 'BRL' as const, cost: numeric(cost_cents), usd_cost: numeric(usd_cost_cents),
        explicit_price: numeric(explicit_price_cents), effective_cost: centsToNumeric(effective_cost_cents),
        unit_price: centsToNumeric(unit_price_cents) };
}

export async function listItems(tx: ActorTransaction, dealId: string) {
    const rows = await tx.select().from(opportunityItems).where(byDeal(dealId)).orderBy(asc(opportunityItems.created_at), asc(opportunityItems.position));
    return rows.map(project);
}

export async function listItemsByDeal(tx: ActorTransaction, dealIds: readonly string[]) {
    if (!dealIds.length) return new Map<string, OpportunityItemRecord[]>();
    const rows = await tx.select().from(opportunityItems).where(and(
        eq(opportunityItems.organization_id, org), sql`${opportunityItems.deal_id} = ANY(${sql.param(dealIds)}::uuid[])`,
    ));
    const byDealId = Map.groupBy(rows, row => row.deal_id);
    return new Map(Array.from(byDealId, ([dealId, items]) => [dealId, items.map(project)]));
}

export async function isDistributor(tx: ActorTransaction, id: string) {
    const [row] = await tx.select({ id: accounts.id }).from(accounts)
        .where(and(eq(accounts.organization_id, org), eq(accounts.id, id), eq(accounts.relationship_type, 'Distribuidor')));
    return Boolean(row);
}

interface NewItem {
    item: ItemValues;
    sku?: string | null;
    productId?: string | null;
}

export async function addItem(tx: ActorTransaction, dealId: string, item: ItemValues) {
    const [created] = await addItems(tx, dealId, [{ item }]);
    return created;
}

export async function addItems(tx: ActorTransaction, dealId: string, items: readonly NewItem[]) {
    const created: OpportunityItemRecord[] = [];
    const batchSize = 500;
    for (let offset = 0; offset < items.length; offset += batchSize) {
        const rows = items.slice(offset, offset + batchSize).map(({ item, sku, productId }) => {
            const values = dbValues(item);
            return sql`(${dealId}, ${values.parent_id}, ${values.distributor_id}, ${values.name}, ${values.quantity},
                ${values.pricing_model}, ${values.is_optional}, ${values.category}, ${values.is_bid}, ${values.cost_currency}, ${values.present_in_usd},
                ${values.cost}, ${values.usd_cost}, ${values.exchange_rate}, ${values.margin_bps}, ${values.explicit_price},
                ${values.effective_cost}, ${values.unit_price}, ${sku ?? null}, ${productId ?? null})`;
        });
        const result = await tx.execute<OpportunityItemRow>(sql`INSERT INTO ${opportunityItems}
            (deal_id, parent_id, distributor_id, name, quantity, pricing_model, is_optional, category, is_bid, cost_currency, present_in_usd,
             cost, usd_cost, exchange_rate, margin_bps, explicit_price, effective_cost, unit_price, sku, product_id)
            VALUES ${sql.join(rows, sql`, `)} RETURNING *`);
        const batch = result.rows.map(project);
        await appendAuditEvents(tx, batch.map(item => itemAuditEvent(dealId, 'created', null, item)));
        created.push(...batch);
    }
    return created;
}

export async function editItem(tx: ActorTransaction, dealId: string, previous: OpportunityItemRecord, item: ItemValues) {
    const [row] = await tx.update(opportunityItems).set({ ...dbValues(item), updated_at: new Date() })
        .where(and(byDeal(dealId), eq(opportunityItems.id, previous.id))).returning();
    if (!row) return undefined;
    const updated = project(row);
    await auditItem(tx, dealId, 'updated', previous, updated);
    return updated;
}

export async function removeItem(tx: ActorTransaction, dealId: string, previous: OpportunityItemRecord) {
    const children = await tx.update(opportunityItems).set({ parent_id: null, updated_at: new Date() })
        .where(and(byDeal(dealId), eq(opportunityItems.parent_id, previous.id))).returning();
    for (const child of children.map(project)) {
        await auditItem(tx, dealId, 'updated', { ...child, parent_id: previous.id }, child);
    }
    const [removed] = await tx.delete(opportunityItems)
        .where(and(byDeal(dealId), eq(opportunityItems.id, previous.id))).returning({ id: opportunityItems.id });
    if (removed) await auditItem(tx, dealId, 'deleted', previous, null);
    return Boolean(removed);
}

function itemAuditEvent(dealId: string, event: 'created' | 'updated' | 'deleted',
    before: OpportunityItemRecord | null, after: OpportunityItemRecord | null) {
    return {
        entity: 'opportunity_items',
        action: 'opportunity_item.' + event,
        entity_id: (after ?? before)!.id,
        before: before && { ...before, deal_id: dealId },
        after: after && { ...after, deal_id: dealId },
    };
}

function auditItem(tx: ActorTransaction, dealId: string, event: 'updated' | 'deleted',
    before: OpportunityItemRecord | null, after: OpportunityItemRecord | null) {
    return appendAuditEvent(tx, itemAuditEvent(dealId, event, before, after));
}

/** Marks the bought optional Items while the Opportunity is still open; the update policy refuses a closed one. */
export async function markItemsPurchased(tx: ActorTransaction, dealId: string, itemIds: readonly string[]) {
    if (!itemIds.length) return;
    const rows = await tx.update(opportunityItems).set({ purchased: true })
        .where(and(byDeal(dealId), inArray(opportunityItems.id, [...itemIds]))).returning({ id: opportunityItems.id });
    await appendAuditEvents(tx, rows.map(row => ({ action: 'opportunity_item.purchased', entity: 'opportunity_items', entity_id: row.id,
        before: { deal_id: dealId, purchased: false }, after: { deal_id: dealId, purchased: true } })));
}
