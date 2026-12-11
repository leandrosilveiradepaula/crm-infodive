'use server';

import { requireSessionContext } from '@/lib/auth-server';
import { createAdminClient } from '@/lib/supabase/admin';
import { readCommercialScope } from '@/lib/commercial-read-scope';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fetch the same tenant/owner-scoped opportunity that the pipeline permits. */
export async function fetchDealForEditor(dealId: string) {
    const context = await requireSessionContext();
    if (typeof dealId !== 'string' || !UUID.test(dealId))
        throw new Error('Deal not found or access denied');
    const id = dealId.toLowerCase();
    const supabase = createAdminClient();
    const scope = await readCommercialScope(supabase, context);

    let query = supabase.from('deals')
        .select('*, deal_products(*)')
        .eq('id', id)
        .eq('organization_id', scope.organizationId)
        .eq('deal_products.organization_id', scope.organizationId);
    if (!scope.viewAll) query = query.eq('owner_id', scope.userId);
    const { data: deal, error } = await query.maybeSingle();

    if (error) throw new Error('Não foi possível carregar a oportunidade.');
    if (!deal || deal.id !== id || deal.organization_id !== scope.organizationId ||
        (!scope.viewAll && deal.owner_id !== scope.userId))
        throw new Error('Deal not found or access denied');
    if (!Array.isArray(deal.deal_products) || deal.deal_products.some((product: unknown) => {
        if (!product || typeof product !== 'object' || Array.isArray(product)) return true;
        const row = product as Record<string, unknown>;
        return row.organization_id !== scope.organizationId || row.deal_id !== id;
    })) throw new Error('Produtos da oportunidade inconsistentes.');

    // Resolve the owner only inside the confirmed organization.
    if (deal.owner_id) {
        const { data: profile, error: ownerError } = await supabase
            .from('profiles')
            .select('id, organization_id, full_name')
            .eq('id', deal.owner_id)
            .eq('organization_id', scope.organizationId)
            .maybeSingle();
        if (ownerError || (profile && (profile.id !== deal.owner_id ||
            profile.organization_id !== scope.organizationId)))
            throw new Error('Não foi possível carregar o responsável pela oportunidade.');
        if (profile) deal.owner = profile.full_name;
    }

    return deal;
}

/**
 * Fetches distributors for the proposal editor.
 */
export async function fetchDistributorsForEditor() {
    const { userId, organizationId } = await requireSessionContext();

    const supabase = createAdminClient();
    const { data, error } = await supabase
        .from('accounts')
        .select(`
            id, name, cnpj, payment_terms, logo_url, 
            account_branches(id, name, cnpj), 
            account_contacts(id, name, email, mobile_phone, landline_phone, role)
        `)
        .eq('organization_id', organizationId)
        .eq('relationship_type', 'Distribuidor')
        .eq('account_branches.organization_id', organizationId)
        .eq('account_contacts.organization_id', organizationId)
        .order('name');

    if (error || !Array.isArray(data)) {
        console.error('[ProposalEditorActions] distributors fetch failed');
        throw new Error('Não foi possível carregar os distribuidores para a proposta.');
    }

    return data;
}
