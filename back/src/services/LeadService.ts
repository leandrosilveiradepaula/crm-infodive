import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import {
    createLeadInputSchema,
    leadSchema,
    updateLeadPatchSchema,
    type Lead,
} from '../contracts/lead';
import { normalizeCasing, normalizeTaxId, normalizeZip } from '../contracts/string-utils';
import { ActorUnavailableError, withActor, type Actor, type ActorTransaction } from '../db/actor';
import { leadHasLinks, normalizeLeadForCreate, normalizeLeadPatch } from '../domain/lead';
import { permissionScope, roleAllowsPermission } from '../domain/permission-matrix';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { requireActorPermission } from '../lib/server-authorization';
import { createAdminClient } from '../lib/supabase/admin';
import * as repository from '../repositories/leads-repository';

function projectLead(row: repository.LeadWithOwner): Lead {
    return leadSchema.parse({
        id: row.id,
        organization_id: row.organization_id,
        owner_id: row.owner_id,
        company: row.company,
        contact_name: row.contact_name,
        email: row.email,
        phone: row.phone ?? '',
        status: row.status,
        ...(row.interest ? { interest: row.interest } : {}),
        ...(row.cnpj ? { cnpj: row.cnpj } : {}),
        ...(row.ie ? { ie: row.ie } : {}),
        ...(row.zip ? { zip: row.zip } : {}),
        ...(row.street ? { street: row.street } : {}),
        ...(row.number ? { number: row.number } : {}),
        ...(row.complement ? { complement: row.complement } : {}),
        ...(row.neighborhood ? { neighborhood: row.neighborhood } : {}),
        ...(row.city ? { city: row.city } : {}),
        ...(row.state ? { state: row.state } : {}),
        ...(row.owner_name ? { owner: row.owner_name } : {}),
        created_at: new Date(row.created_at).toISOString(),
        updated_at: new Date(row.updated_at).toISOString(),
    });
}

export function createLeadsService(deps: { runWithActor?: typeof withActor } = {}) {
    async function runWithActor<T>(actor: Actor, work: (tx: ActorTransaction) => Promise<T>): Promise<T> {
        try {
            return await (deps.runWithActor ?? withActor)(actor, work);
        } catch (error) {
            if (error instanceof ActorUnavailableError) throw new CrmApiError('CRM_UNAUTHENTICATED');
            throw error;
        }
    }

    return {
        async list(actor: Actor): Promise<Lead[]> {
            const scope = permissionScope(actor.role, 'leads:read');
            if (!scope) throw new CrmApiError('CRM_FORBIDDEN');
            const options = scope === 'own' ? { ownerId: actor.userId } : {};
            return runWithActor(actor, async (tx) => (await repository.listLeads(tx, options)).map(projectLead));
        },

        async create(actor: Actor, input: unknown): Promise<Lead> {
            requireActorPermission(actor, 'leads:create', {
                organizationId: actor.organizationId,
                ownerId: actor.userId,
            });
            const parsed = createLeadInputSchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const normalized = normalizeLeadForCreate(parsed.data);
            return runWithActor(actor, async (tx) => projectLead(await repository.insertLead(tx, normalized)));
        },

        async update(actor: Actor, id: unknown, patch: unknown): Promise<Lead> {
            if (!roleAllowsPermission(actor.role, 'leads:edit')) throw new CrmApiError('CRM_FORBIDDEN');
            const parsedId = z.uuid().safeParse(id);
            const parsedPatch = updateLeadPatchSchema.safeParse(patch);
            if (!parsedId.success || !parsedPatch.success) throw new CrmApiError('CRM_VALIDATION');
            const normalized = normalizeLeadPatch(parsedPatch.data);

            return runWithActor(actor, async (tx) => {
                const existing = await repository.lockLeadById(tx, parsedId.data);
                if (!existing) throw new CrmApiError('CRM_NOT_FOUND', 'Lead não encontrado.');
                requireActorPermission(actor, 'leads:edit', {
                    organizationId: existing.organization_id,
                    ownerId: existing.owner_id,
                });
                if (existing.status === 'Convertido') {
                    throw new CrmApiError('CRM_CONFLICT', 'Leads convertidos não podem ser alterados.');
                }
                return projectLead(await repository.updateLeadRow(tx, existing, normalized));
            });
        },

        async delete(actor: Actor, id: unknown): Promise<{ id: string }> {
            if (!roleAllowsPermission(actor.role, 'leads:delete')) throw new CrmApiError('CRM_FORBIDDEN');
            const parsedId = z.uuid().safeParse(id);
            if (!parsedId.success) throw new CrmApiError('CRM_VALIDATION');

            return runWithActor(actor, async (tx) => {
                const existing = await repository.lockLeadById(tx, parsedId.data);
                if (!existing) throw new CrmApiError('CRM_NOT_FOUND', 'Lead não encontrado.');
                if (leadHasLinks(existing.status)) {
                    throw new CrmApiError('CRM_CONFLICT', 'Leads convertidos possuem vínculos e não podem ser excluídos.');
                }
                requireActorPermission(actor, 'leads:delete', {
                    organizationId: existing.organization_id,
                    hasLinks: false,
                });
                const deleted = await repository.deleteLeadRow(tx, existing);
                if (!deleted) {
                    throw new CrmApiError('CRM_CONFLICT', 'Não foi possível excluir este lead.');
                }
                return { id: existing.id };
            });
        },
    };
}

/** Legacy conversion bridge preserved until Story 6.2 migrates lead conversion to the new database. */
export class LeadService {
    static async convertLeadToDeal(userId: string, organizationId: string, leadId: string, conversionData: Partial<Lead>) {
        const supabase = createAdminClient();
        // Explicit address fields only. Company, contact, financial value and
        // status are read inside the transaction from the persisted lead.
        const details = {
            cnpj: normalizeTaxId(conversionData.cnpj), ie: conversionData.ie ?? null,
            zip: normalizeZip(conversionData.zip), street: normalizeCasing(conversionData.street, 'address'),
            number: conversionData.number ?? null, complement: conversionData.complement ?? null,
            neighborhood: normalizeCasing(conversionData.neighborhood, 'address'),
            city: normalizeCasing(conversionData.city, 'address'), state: normalizeCasing(conversionData.state, 'address'),
        };
        const { data, error } = await supabase.rpc('crm_convert_lead_atomic', {
            p_org: organizationId, p_actor: userId, p_lead: leadId, p_details: details,
        });
        if (error || data?.success !== true || !data.account_id || !data.contact_id || !data.deal_id) {
            throw new Error(commercialRpcError(error, 'Conversão não confirmada. Recarregue e tente novamente.'));
        }
        return data as { success: true; account_id: string; contact_id: string; deal_id: string; replayed: boolean };
    }
}
