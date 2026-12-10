import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { OPEN_LEAD_STATUSES, type LeadConversionReceipt, type LeadStatus } from '../contracts/lead';
import type { ActorTransaction } from '../db/actor';
import { leads, profiles, type LeadRow } from '../db/schema';
import type { NormalizedLeadInsert, NormalizedLeadPatch } from '../domain/lead';
import { appendAuditEvent } from './audit-events-repository';

const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;

export interface LeadWithOwner extends LeadRow {
    readonly owner_name: string | null;
}

const leadColumns = {
    id: leads.id,
    organization_id: leads.organization_id,
    owner_id: leads.owner_id,
    company: leads.company,
    contact_name: leads.contact_name,
    email: leads.email,
    phone: leads.phone,
    status: leads.status,
    interest: leads.interest,
    cnpj: leads.cnpj,
    ie: leads.ie,
    zip: leads.zip,
    street: leads.street,
    number: leads.number,
    complement: leads.complement,
    neighborhood: leads.neighborhood,
    city: leads.city,
    state: leads.state,
    created_at: leads.created_at,
    updated_at: leads.updated_at,
    conversion_receipt: leads.conversion_receipt,
    owner_name: profiles.name,
};

export async function listLeads(tx: ActorTransaction, options: { ownerId?: string } = {}): Promise<LeadWithOwner[]> {
    const predicate = options.ownerId
        ? and(eq(leads.organization_id, currentOrganizationId), eq(leads.owner_id, options.ownerId))
        : eq(leads.organization_id, currentOrganizationId);
    return tx
        .select(leadColumns)
        .from(leads)
        .leftJoin(profiles, eq(leads.owner_id, profiles.id))
        .where(predicate)
        .orderBy(desc(leads.created_at), desc(leads.id));
}

export async function findOwnerName(tx: ActorTransaction, ownerId: string): Promise<string | null> {
    const [row] = await tx
        .select({ name: profiles.name })
        .from(profiles)
        .where(and(eq(profiles.organization_id, currentOrganizationId), eq(profiles.id, ownerId)));
    return row?.name ?? null;
}

export async function lockLeadById(tx: ActorTransaction, id: string): Promise<LeadRow | undefined> {
    const [row] = await tx
        .select()
        .from(leads)
        .where(and(eq(leads.organization_id, currentOrganizationId), eq(leads.id, id)))
        .for('update');
    return row;
}

export async function insertLead(tx: ActorTransaction, values: NormalizedLeadInsert): Promise<LeadWithOwner> {
    // Explicit columns preserve column-level grants on crm_app (no INSERT grant on id/created_at/updated_at).
    const result = await tx.execute<LeadRow>(sql`
        INSERT INTO ${leads} (
            organization_id, owner_id, company, contact_name, email, phone, status,
            interest, cnpj, ie, zip, street, number, complement, neighborhood, city, state
        ) VALUES (
            NULLIF(current_setting('app.organization_id', true), '')::uuid,
            NULLIF(current_setting('app.user_id', true), '')::uuid,
            ${values.company}, ${values.contact_name}, ${values.email}, ${values.phone}, ${values.status},
            ${values.interest}, ${values.cnpj}, ${values.ie}, ${values.zip}, ${values.street},
            ${values.number}, ${values.complement}, ${values.neighborhood}, ${values.city}, ${values.state}
        )
        RETURNING *
    `);
    const [created] = result.rows;
    await appendAuditEvent(tx, {
        action: 'lead.created',
        entity: 'leads',
        entity_id: created.id,
        before: null,
        after: {
            owner_id: created.owner_id,
            status: created.status,
            company: created.company,
            contact_name: created.contact_name,
            email: created.email,
        },
    });
    return { ...created, owner_name: await findOwnerName(tx, created.owner_id) };
}

export async function updateLeadRow(
    tx: ActorTransaction,
    previous: LeadRow,
    patch: Omit<NormalizedLeadPatch, 'status'> & { status?: LeadStatus; conversion_receipt?: LeadConversionReceipt },
): Promise<LeadWithOwner> {
    const [updated] = await tx
        .update(leads)
        .set({ ...patch, updated_at: new Date() })
        .where(and(eq(leads.organization_id, currentOrganizationId), eq(leads.id, previous.id)))
        .returning();
    if (!updated) throw new Error('Lead não encontrado ou alteração sem permissão.');

    const changedFields = (Object.keys(patch) as Array<keyof typeof patch>).filter(
        (field) => updated[field] !== previous[field],
    );
    await appendAuditEvent(tx, {
        action: patch.conversion_receipt ? 'lead.converted' : 'lead.updated',
        entity: 'leads',
        entity_id: updated.id,
        before: {
            status: previous.status,
            company: previous.company,
            contact_name: previous.contact_name,
            email: previous.email,
            changed_fields: changedFields,
        },
        after: {
            status: updated.status,
            ...(patch.conversion_receipt ?? {}),
            company: updated.company,
            contact_name: updated.contact_name,
            email: updated.email,
            changed_fields: changedFields,
        },
    });
    return { ...updated, owner_name: await findOwnerName(tx, updated.owner_id) };
}

export async function deleteLeadRow(tx: ActorTransaction, existing: LeadRow): Promise<boolean> {
    const deleted = await tx
        .delete(leads)
        .where(and(
            eq(leads.organization_id, currentOrganizationId),
            eq(leads.id, existing.id),
            ne(leads.status, 'Convertido' satisfies LeadStatus),
        ))
        .returning({ id: leads.id });
    if (deleted.length !== 1) return false;

    await appendAuditEvent(tx, {
        action: 'lead.deleted',
        entity: 'leads',
        entity_id: existing.id,
        before: {
            owner_id: existing.owner_id,
            status: existing.status,
            company: existing.company,
            contact_name: existing.contact_name,
            email: existing.email,
        },
        after: null,
    });
    return true;
}

/** Transfers only open leads (Novo, Qualificado) inside the caller's archive transaction. */
export async function transferOpenLeads(
    tx: ActorTransaction,
    owners: { readonly fromProfileId: string; readonly toProfileId: string },
): Promise<number> {
    const moved = await tx
        .update(leads)
        .set({ owner_id: owners.toProfileId, updated_at: new Date() })
        .where(and(
            eq(leads.organization_id, currentOrganizationId),
            eq(leads.owner_id, owners.fromProfileId),
            inArray(leads.status, [...OPEN_LEAD_STATUSES]),
        ))
        .returning({ id: leads.id });
    return moved.length;
}
