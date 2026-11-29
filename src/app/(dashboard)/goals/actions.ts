'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { requireSessionContext } from '@/lib/auth-server';
import { requirePermission } from '@/lib/server-authorization';
import { validateGoalMutation, validateCampaignMutation, validateDistributionWeights } from '@/lib/goal-mutation-validation';
import { revalidatePath } from 'next/cache';
import { Campaign, Scenario, UserGoalData } from '@/types/goal';

export async function getUsersWithGoals() {
    const { organizationId } = await requireSessionContext();
    const supabase = createAdminClient();

    const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('organization_id', organizationId)
        .order('full_name');

    if (error) { console.error('[GoalsActions] users fetch failed'); return []; }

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
    const { error } = await supabase.from('scenarios').insert([{
        ...scenario,
        user_id: userId,
        organization_id: organizationId
    }]);
    if (error) return { success: false, error: 'Não foi possível processar a meta.' };
    revalidatePath('/goals');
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
    if (error || !deleted) return { success: false, error: 'Não foi possível processar a meta.' };
    revalidatePath('/goals');
    return { success: true };
}

export async function applyScenarioToGoals(
    scenarioId: string,
    customWeights?: { user_id: string; weight: number }[]
) {
    const { organizationId, userId } = await requirePermission('goals:manage');
    const supabase = createAdminClient();

    const { data: scenario, error: scenarioError } = await supabase
        .from('scenarios')
        .select('*')
        .eq('id', scenarioId)
        .eq('organization_id', organizationId)
        .eq('user_id', userId)
        .single();
    if (scenarioError || !scenario) return { success: false, error: 'Cenário não encontrado.' };

    const { data: users, error: usersError } = await supabase
        .from('profiles').select('id').eq('organization_id', organizationId);
    if (usersError || !users || users.length === 0)
        return { success: false, error: 'Nenhum usuário encontrado.' };

    const totalGoal = Number(scenario.revenue_goal);
    if (!Number.isFinite(totalGoal) || totalGoal <= 0) return { success: false, error: 'Cenário sem meta de faturamento definida.' };

    const qPct = scenario.quarterly_percentages || { q1: 25, q2: 25, q3: 25, q4: 25 };
    const quarterly = [qPct.q1, qPct.q2, qPct.q3, qPct.q4];
    if (quarterly.some(p => typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 100) ||
        Math.abs(quarterly.reduce((sum, p) => sum + p, 0) - 100) >= 0.5) {
        return { success: false, error: 'Distribuição trimestral inválida.' };
    }
    const useCustomWeights = customWeights !== undefined;
    if (useCustomWeights && !validateDistributionWeights(customWeights, users.map(u => u.id))) {
        return { success: false, error: 'Distribuição de metas inválida. Revise os usuários e percentuais.' };
    }

    const weightMap = new Map<string, number>();
    if (useCustomWeights) for (const w of customWeights!) weightMap.set(w.user_id, w.weight / 100);

    const updatePromises = users.map(async (user) => {
        const ratio = useCustomWeights ? (weightMap.get(user.id) ?? 0) : 1 / users.length;
        const individualMonthly = totalGoal * ratio;
        const individualYearly = individualMonthly * 12;
        const payload = {
            monthly_goal: individualMonthly,
            yearly_goal: individualYearly,
            quarterly_goals: {
                q1: individualYearly * (qPct.q1 / 100),
                q2: individualYearly * (qPct.q2 / 100),
                q3: individualYearly * (qPct.q3 / 100),
                q4: individualYearly * (qPct.q4 / 100),
            }
        };
        return supabase
            .from('profiles')
            .update(payload)
            .eq('id', user.id)
            .eq('organization_id', organizationId)
            .select();
    });

    try {
        const results = await Promise.all(updatePromises);
        const hasErrors = results.some(r => r.error);
        if (hasErrors) {
            return { success: false, error: 'Não foi possível processar a meta.' };
        }
        const totalRowsAffected = results.reduce((sum, res) => sum + (res.data?.length || 0), 0);
        if (totalRowsAffected !== users.length)
            return { success: false, error: 'Distribuição incompleta. Revise as metas antes de repetir.' };
    } catch {
        return { success: false, error: 'Não foi possível processar a meta.' };
    }

    revalidatePath('/goals');
    revalidatePath('/goals-commissions');
    return { success: true };
}
