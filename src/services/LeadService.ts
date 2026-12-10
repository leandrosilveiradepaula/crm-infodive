import { createAdminClient } from '@/lib/supabase/admin';
import { Lead } from '@/types/lead';
import { commercialRpcError } from '@/lib/commercial-rpc-errors';
import { normalizeCasing, normalizeTaxId, normalizePhone, normalizeZip } from '@/lib/string-utils';

export class LeadService {
    static async getLeads(userId: string, organizationId: string) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('leads')
            .select('*')
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        if (error || !Array.isArray(data)) throw new Error('Não foi possível carregar os leads.');
        return data as Lead[];
    }

    static async createLead(userId: string, organizationId: string, lead: Partial<Lead>) {
        const supabase = createAdminClient();
        const normalizedLead = {
            ...lead,
            company: normalizeCasing(lead.company, 'name'),
            contact_name: normalizeCasing(lead.contact_name, 'name'),
            cnpj: normalizeTaxId(lead.cnpj),
            phone: normalizePhone(lead.phone),
            street: normalizeCasing(lead.street, 'address'),
            neighborhood: normalizeCasing(lead.neighborhood, 'address'),
            city: normalizeCasing(lead.city, 'address'),
            state: normalizeCasing(lead.state, 'address'),
            zip: normalizeZip(lead.zip),
            interest: normalizeCasing(lead.interest, 'name'),
            organization_id: organizationId
        };
        const { data, error } = await supabase
            .from('leads')
            .insert([normalizedLead])
            .select()
            .single();

        if (error || typeof data?.id !== 'string' || !data.id.trim() || data.organization_id !== organizationId ||
            (lead.id != null && data.id !== lead.id)) {
            throw new Error('Não foi possível salvar o lead.');
        }
        return data;
    }

    static async updateLead(userId: string, id: string, organizationId: string, updates: Partial<Lead>) {
        const supabase = createAdminClient();
        const { id: _id, organization_id: _org, created_at: _created, updated_at: _updated, ...editable } = updates;
        const normalizedUpdates = { ...editable };
        if (updates.company) normalizedUpdates.company = normalizeCasing(updates.company, 'name');
        if (updates.contact_name) normalizedUpdates.contact_name = normalizeCasing(updates.contact_name, 'name');
        if (updates.cnpj) normalizedUpdates.cnpj = normalizeTaxId(updates.cnpj);
        if (updates.phone) normalizedUpdates.phone = normalizePhone(updates.phone);
        if (updates.street) normalizedUpdates.street = normalizeCasing(updates.street, 'address');
        if (updates.neighborhood) normalizedUpdates.neighborhood = normalizeCasing(updates.neighborhood, 'address');
        if (updates.city) normalizedUpdates.city = normalizeCasing(updates.city, 'address');
        if (updates.state) normalizedUpdates.state = normalizeCasing(updates.state, 'address');
        if (updates.zip) normalizedUpdates.zip = normalizeZip(updates.zip);
        if (updates.interest) normalizedUpdates.interest = normalizeCasing(updates.interest, 'name');

        const { data, error } = await supabase
            .from('leads')
            .update(normalizedUpdates)
            .eq('id', id)
            .eq('organization_id', organizationId)
            .select('id, organization_id')
            .maybeSingle();
        if (error || data?.id !== id || data.organization_id !== organizationId) throw new Error('Não foi possível atualizar o lead.');
        return true;
    }

    static async deleteLead(userId: string, id: string, organizationId: string) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('leads')
            .delete()
            .eq('id', id)
            .eq('organization_id', organizationId)
            .select('id, organization_id')
            .maybeSingle();
        if (error || data?.id !== id || data.organization_id !== organizationId) throw new Error('Não foi possível excluir o lead.');
        return true;
    }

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
        if (error || data?.success !== true ||
            ![data.account_id, data.contact_id, data.deal_id].every(id => typeof id === 'string' && id.trim().length > 0) ||
            typeof data.replayed !== 'boolean') {
            throw new Error(commercialRpcError(error, 'Conversão não confirmada. Recarregue e tente novamente.'));
        }
        return data as {success: true; account_id: string; contact_id: string; deal_id: string; replayed: boolean};
    }
}
