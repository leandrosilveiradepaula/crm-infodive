import { createAdminClient } from '@/lib/supabase/admin';
import { Lead } from '@/types/lead';
import { normalizeCasing, normalizeTaxId, normalizePhone, normalizeZip } from '@/lib/string-utils';

export class LeadService {
    static async getLeads(userId: string, organizationId: string) {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('leads')
            .select('*')
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        if (error) throw new Error('Não foi possível carregar os leads.');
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

        if (error) throw new Error('Não foi possível salvar o lead.');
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

        const { error } = await supabase
            .from('leads')
            .update(normalizedUpdates)
            .eq('id', id)
            .eq('organization_id', organizationId);
        if (error) throw new Error('Não foi possível atualizar o lead.');
        return true;
    }

    static async deleteLead(userId: string, id: string, organizationId: string) {
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('leads')
            .delete()
            .eq('id', id)
            .eq('organization_id', organizationId);
        if (error) throw new Error('Não foi possível excluir o lead.');
        return true;
    }

    static async convertLeadToDeal(userId: string, organizationId: string, leadId: string, conversionData: Partial<Lead>) {
        const supabase = createAdminClient();

        // Never trust the ID, organization, status or monetary value in the browser payload.
        const { data: source, error: sourceError } = await supabase.from('leads')
            .select('*').eq('id', leadId).eq('organization_id', organizationId).single();
        if (sourceError || !source || source.status === 'Convertido' || source.status === 'Perdido') {
            throw new Error('Lead indisponível, já convertido ou perdido.');
        }
        const company = normalizeCasing(source.company, 'name');
        const contactName = normalizeCasing(source.contact_name, 'name');
        const cnpj = normalizeTaxId(conversionData.cnpj);
        const cnpjDigits = cnpj.replace(/\D/g, '');
        if (!company || !contactName || cnpjDigits.length !== 14) {
            throw new Error('Empresa, contato e CNPJ válido são necessários para converter.');
        }
        const value = source.value == null ? 0 : Number(source.value);
        if (!Number.isFinite(value) || value < 0) throw new Error('Valor do lead inválido.');
        // A pre-existing company can mean a previous interrupted conversion. Do not
        // create a duplicate or silently merge different customers.
        const { data: existing, error: existingError } = await supabase.from('accounts')
            .select('id').eq('organization_id', organizationId)
            .in('cnpj', [...new Set([cnpj, cnpjDigits])]).limit(1);
        if (existingError || !Array.isArray(existing)) throw new Error('Não foi possível verificar o cadastro da empresa.');
        if (existing.length) throw new Error('Já existe empresa com esse CNPJ. Revise o cadastro antes de converter.');
        // These PostgREST requests are not a single database transaction. Fail
        // explicitly on every partial failure; never claim atomicity or retry writes.

        // 2. Create Account
        const accountData = {
            organization_id: organizationId,
            name: company,
            cnpj,
            ie: conversionData.ie,
            zip: normalizeZip(conversionData.zip),
            street: normalizeCasing(conversionData.street, 'address'),
            number: conversionData.number,
            complement: conversionData.complement,
            neighborhood: normalizeCasing(conversionData.neighborhood, 'address'),
            city: normalizeCasing(conversionData.city, 'address'),
            state: normalizeCasing(conversionData.state, 'address'),
            segment: normalizeCasing(source.interest, 'name') || 'Novos Negócios',
            status: 'Ativo'
        };

        const { data: newAccount, error: accError } = await supabase
            .from('accounts')
            .insert([accountData])
            .select()
            .single();

        if (accError || !newAccount?.id) throw new Error('Não foi possível criar a empresa da conversão.');

        // 3. Create Contact for Account
        const contactData = {
            organization_id: organizationId,
            account_id: newAccount.id,
            name: contactName,
            email: source.email,
            mobile_phone: normalizePhone(source.phone),
            role: 'Contato Comercial',
            is_primary: true
        };

        const { error: contactError } = await supabase.from('account_contacts').insert([contactData]);
        if (contactError) throw new Error('Conversão interrompida após criar a empresa. Revise os cadastros antes de tentar novamente.');

        // 4. Create Deal
        const dealData = {
            organization_id: organizationId,
            title: `Oportunidade: ${source.interest || 'Novos Produtos'}`,
            account_id: newAccount.id,
            company,
            stage: 'qualification',
            value,
            probability: 30,
            expected_close_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
            owner_id: userId
        };

        const { error: dealError } = await supabase.from('deals').insert([dealData]);
        if (dealError) throw new Error('Conversão interrompida após criar empresa/contato. Revise os cadastros antes de tentar novamente.');

        // Mark the source only after all required records were successfully created.
        let completion = supabase.from('leads').update({
            cnpj, ie: conversionData.ie, zip: accountData.zip, street: accountData.street,
            number: accountData.number, complement: accountData.complement,
            neighborhood: accountData.neighborhood, city: accountData.city, state: accountData.state,
            status: 'Convertido'
        }).eq('id', leadId).eq('organization_id', organizationId);
        completion = source.status == null ? completion.is('status', null) : completion.eq('status', source.status);
        const { data: completed, error: leadError } = await completion.select('id').single();
        if (leadError || !completed) throw new Error('Registros criados, mas lead não finalizado. Revise a conversão antes de repetir.');

        return { success: true };
    }
}
