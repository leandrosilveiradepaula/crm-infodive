'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { requireSessionContext } from '@/lib/auth-server';
import { requirePermission } from '@/lib/server-authorization';
import { validateGoalMutation, validateCampaignMutation } from '@/lib/goal-mutation-validation';
import { revalidatePath } from 'next/cache';
import { Campaign, Scenario, UserGoalData } from '@/types/goal';
import { calculateDealCommission } from '@/utils/commissionCalculator';

export async function getUsersWithGoals() {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();

    const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('organization_id', organizationId)
        .order('full_name');

    if (error) { console.error('[GoalsCommissionsActions] users fetch failed'); return []; }

    return data.map((user: any) => ({
        user_id: user.id || user.user_id,
        name: user.full_name,
        email: user.email,
        role: user.role,
        avatar: user.avatar_url || user.name?.charAt(0).toUpperCase(),
        monthly_goal: user.monthly_goal || 0,
        yearly_goal: user.yearly_goal || 0,
        quarterly_goals: user.quarterly_goals || { q1: 0, q2: 0, q3: 0, q4: 0 },
        commission_rules: user.commission_rules || {
            hardware: { base: 0, new: 0 }, software: { base: 0, new: 0 }, services: { base: 0, new: 0 }
        },
        status: user.status
    }));
}

export async function updateUserGoals(userId: string, data: Partial<UserGoalData>) {
    const { organizationId } = await requirePermission('goals:manage');
    const supabase = createAdminClient();
    const payload = validateGoalMutation(data);
    if (!payload) return { success: false, error: 'Campos de metas ou comissões inválidos.' };
    const { data: saved, error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', userId)
        .eq('organization_id', organizationId)
        .select('id').maybeSingle();
    if (error || !saved) return { success: false, error: 'Não foi possível processar a comissão.' };
    revalidatePath('/goals-commissions');
    return { success: true };
}

export async function getCampaigns(): Promise<Campaign[]> {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();
    const { data, error } = await supabase
        .from('campaigns').select('*')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false });
    if (error) return [];
    return data.map((c: any) => ({ ...c, start_date: c.start_date, end_date: c.end_date }));
}

export async function createCampaign(campaign: Partial<Campaign>) {
    const { organizationId } = await requirePermission('goals:manage');
    const supabase = createAdminClient();
    const payload = validateCampaignMutation(campaign);
    if (!payload?.name) return { success: false, error: 'Campos da campanha inválidos.' };
    const { error } = await supabase.from('campaigns').insert([{ ...payload, organization_id: organizationId }]);
    if (error) return { success: false, error: 'Não foi possível processar a comissão.' };
    revalidatePath('/goals-commissions');
    return { success: true };
}

export async function updateCampaign(id: string, updates: Partial<Campaign>) {
    const { organizationId } = await requirePermission('goals:manage');
    const supabase = createAdminClient();
    const payload = validateCampaignMutation(updates);
    if (!payload) return { success: false, error: 'Campos da campanha inválidos.' };
    const { data: saved, error } = await supabase
        .from('campaigns')
        .update(payload)
        .eq('id', id)
        .eq('organization_id', organizationId)
        .select('id').maybeSingle();
    if (error || !saved) return { success: false, error: 'Não foi possível processar a comissão.' };
    revalidatePath('/goals-commissions');
    return { success: true };
}

export async function deleteCampaign(id: string) {
    const { organizationId } = await requirePermission('goals:manage');
    const supabase = createAdminClient();
    const { data: deleted, error } = await supabase
        .from('campaigns')
        .delete()
        .eq('id', id)
        .eq('organization_id', organizationId)
        .select('id').maybeSingle();
    if (error || !deleted) return { success: false, error: 'Não foi possível processar a comissão.' };
    revalidatePath('/goals-commissions');
    return { success: true };
}

export async function getScenarios(userId: string): Promise<Scenario[]> {
    const { organizationId, userId: actorId } = await requireSessionContext();
    if (actorId !== userId) throw new Error('Acesso negado ao cenário.');
    const supabase = createAdminClient();
    const { data, error } = await supabase
        .from('scenarios')
        .select('*')
        .eq('user_id', userId)
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false });
    if (error) return [];
    return data as Scenario[];
}

export async function saveScenario(scenario: Partial<Scenario>) {
    const { userId, organizationId } = await requireSessionContext();
    const supabase = createAdminClient();
    const { error } = await supabase.from('scenarios').insert([{ ...scenario, user_id: userId, organization_id: organizationId }]);
    if (error) return { success: false, error: 'Não foi possível processar a comissão.' };
    revalidatePath('/goals-commissions');
    return { success: true };
}

export async function deleteScenario(id: string) {
    const { organizationId, userId } = await requireSessionContext();
    const supabase = createAdminClient();
    const { data: deleted, error } = await supabase
        .from('scenarios')
        .delete()
        .eq('id', id)
        .eq('organization_id', organizationId)
        .eq('user_id', userId)
        .select('id').maybeSingle();
    if (error || !deleted) return { success: false, error: 'Não foi possível processar a comissão.' };
    revalidatePath('/goals-commissions');
    return { success: true };
}

export async function getCommissionDeals() {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();
    const { data, error } = await supabase
        .from('deals').select('*, deal_products(*), customer:accounts!deals_account_id_fkey(name)')
        .eq('organization_id', organizationId)
        .eq('stage', 'won')
        .order('won_at', { ascending: false });
    if (error) return [];
    return data;
}

export async function updateDealCommissionStatus(dealId: string, updates: unknown) {
    const { organizationId } = await requirePermission('goals:manage');
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
        return { success: false, error: 'Alteração de comissão inválida.' };
    }
    const request = updates as Record<string, unknown>;
    if (Object.keys(request).some(k => !['commission_status','commission_paid_at','commission_value_final'].includes(k)) ||
        !['paid','pending'].includes(String(request.commission_status))) {
        return { success: false, error: 'Alteração de comissão inválida.' };
    }
    const supabase = createAdminClient();
    const { data: deal, error: dealError } = await supabase.from('deals')
        .select('*, deal_products(*)').eq('id', dealId).eq('organization_id', organizationId)
        .eq('stage', 'won').single();
    if (dealError || !deal) return { success: false, error: 'Venda não encontrada.' };
    const paid = request.commission_status === 'paid';
    if ((deal.commission_status || 'pending') === request.commission_status) {
        return { success: true }; // do not overwrite a previously frozen value or timestamp
    }
    let value: number | null = null;
    if (paid) {
        const { data: owner, error: ownerError } = await supabase.from('profiles')
            .select('commission_rules').eq('id', deal.owner_id).eq('organization_id', organizationId).single();
        if (ownerError || !owner || !Array.isArray(deal.deal_products) || !deal.deal_products.length ||
            deal.deal_products.some((p: any) => p.organization_id !== organizationId ||
                p.quantity == null || Number(p.quantity) <= 0 || !Number.isFinite(Number(p.quantity)) ||
                p.unit_price == null || !Number.isFinite(Number(p.unit_price)) ||
                p.cost == null || !Number.isFinite(Number(p.cost)))) {
            return { success: false, error: 'Dados insuficientes para calcular a comissão.' };
        }
        // Preserve the existing commercial formula, but compute against persisted
        // data rather than accepting a browser-supplied value or payment timestamp.
        value = calculateDealCommission(deal, owner.commission_rules, 0).commission;
        if (!Number.isFinite(value)) return { success: false, error: 'Comissão inválida.' };
    }
    let query = supabase.from('deals').update({
        commission_status: paid ? 'paid' : 'pending',
        commission_paid_at: paid ? new Date().toISOString() : null,
        commission_value_final: value,
    }).eq('id', dealId).eq('organization_id', organizationId).eq('stage', 'won');
    query = deal.commission_status == null ? query.is('commission_status', null) : query.eq('commission_status', deal.commission_status);
    const { data: saved, error } = await query.select('id').maybeSingle();
    if (error || !saved) return { success: false, error: 'Comissão não atualizada. Recarregue e revise.' };
    revalidatePath('/goals-commissions');
    revalidatePath('/goals');
    return { success: true };
}
