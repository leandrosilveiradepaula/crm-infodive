'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { requireSessionContext } from '@/lib/auth-server';
import { requirePermission } from '@/lib/server-authorization';
import { validateGoalMutation, validateCampaignMutation } from '@/lib/goal-mutation-validation';
import { revalidatePath } from 'next/cache';
import { Campaign, Scenario, UserGoalData } from '@/types/goal';
import { commercialRpcError } from '@/lib/commercial-rpc-errors';
import { readCommercialScope, requireCompleteCommercialRows } from '@/lib/commercial-read-scope';

export async function getUsersWithGoals() {
    const ctx=await requireSessionContext();
    const db=createAdminClient();
    const scope=await readCommercialScope(db,ctx);
    let query=db.from('profiles').select('id,organization_id,full_name,email,role,avatar_url,monthly_goal,yearly_goal,quarterly_goals,commission_rules,status',{count:'exact'})
        .eq('organization_id',ctx.organizationId);
    if(!scope.viewAll)query=query.eq('id',ctx.userId);
    const response=await query.order('full_name').order('id').limit(1000);
    const data=requireCompleteCommercialRows(response.data,response.count,response.error);
    if(data.some(user=>user.organization_id!==ctx.organizationId||(!scope.viewAll&&user.id!==ctx.userId)))throw Error('Metas indisponíveis.');
    
    return data.map((user: any) => ({
        id: user.id,
        name: user.full_name,
        email: user.email,
        role: user.role,
        avatar: user.avatar_url || user.name?.charAt(0).toUpperCase(),
        monthly_goal: user.monthly_goal,
        yearly_goal: user.yearly_goal,
        quarterly_goals: user.quarterly_goals,
        commission_rules: user.commission_rules,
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
    if (error || !saved) return { success: false, error: 'Não foi possível processar a meta.' };
    revalidatePath('/goals');
    return { success: true };
}

export async function getCampaigns(): Promise<Campaign[]> {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();
    const { data, error } = await supabase
        .from('campaigns')
        .select('*')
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
    if (error) return { success: false, error: 'Não foi possível processar a meta.' };
    revalidatePath('/goals');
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
    if (error || !saved) return { success: false, error: 'Não foi possível processar a meta.' };
    revalidatePath('/goals');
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
    if (error || !deleted) return { success: false, error: 'Não foi possível processar a meta.' };
    revalidatePath('/goals');
    return { success: true };
}

export async function getScenarios(userId: string): Promise<Scenario[]> {
    const { userId: actorId } = await requireSessionContext();
    if (actorId !== userId) throw new Error('Acesso negado ao cenário.');
    const { data, error } = await createAdminClient().from('scenarios').select('*').eq('user_id', actorId).order('created_at', { ascending: false });
    if (error) throw new Error('Não foi possível carregar os cenários.');
    return data as Scenario[];
}

export async function saveScenario(scenario: Partial<Scenario>) {
    const { userId, organizationId } = await requireSessionContext();
    if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario) || !scenario.name?.trim()) return { success: false, error: 'Cenário inválido.' };
    const fields = ['name','fixed_costs','variable_costs','desired_margin','headcount','staff','quarterly_percentages','payroll_tax','revenue_goal','input_goal_value','goal_mode'];
    const payload = Object.fromEntries(Object.entries(scenario).filter(([key, value]) => fields.includes(key) && value !== undefined));
    const { data, error } = await createAdminClient().rpc('crm_save_personal_scenario', { p_org: organizationId, p_actor: userId, p_fields: payload });
    if (error || !data?.id) return { success: false, error: 'Não foi possível salvar o cenário.' };
    revalidatePath('/goals');
    return { success: true };
}

export async function deleteScenario(id: string) {
    const { userId } = await requireSessionContext();
    const { data: deleted, error } = await createAdminClient().from('scenarios').delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
    if (error || !deleted) return { success: false, error: 'Não foi possível excluir o cenário.' };
    revalidatePath('/goals');
    return { success: true };
}

export async function applyScenarioToGoals(
    scenarioId: string,
    customWeights?: { user_id: string; weight: number }[]
) {
    const { organizationId, userId } = await requirePermission('goals:manage');
    const { data, error } = await createAdminClient().rpc('crm_apply_goals_atomic', {
        p_org: organizationId, p_actor: userId, p_scenario: scenarioId,
        p_weights: customWeights ?? null,
    });
    if (error || data?.success !== true || !Number.isInteger(data.updated) || data.updated <= 0) {
        return { success: false, error: commercialRpcError(error, 'Distribuição não confirmada. Recarregue e revise as metas.') };
    }
    revalidatePath('/goals');
    revalidatePath('/goals-commissions');
    return { success: true };
}
