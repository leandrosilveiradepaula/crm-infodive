import { createAdminClient } from '../lib/supabase/admin';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import { validateGoalMutation, validateCampaignMutation } from '../contracts/goal-mutation-validation';
import type { Campaign, Scenario, UserGoalData } from '../contracts/goal';
import type { CommissionRules, QuarterlyGoals } from '../contracts/user';
import type { Database } from '../contracts/database';
import type { Deal } from '../contracts/deal';
import type { Profile } from '../contracts/profile';
import { calculateDealCommission, frozenCommissionValue } from '../contracts/commissionCalculator';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { readCommercialScope, requireCompleteCommercialRows } from '../lib/commercial-read-scope';

export async function getUsersWithGoals() {
    const ctx = await requireSessionContext();
    const db = createAdminClient();
    const scope = await readCommercialScope(db, ctx);
    let query = db
        .from('profiles')
        .select(
            'id,organization_id,full_name,email,role,avatar_url,monthly_goal,yearly_goal,quarterly_goals,commission_rules,status',
            { count: 'exact' },
        )
        .eq('organization_id', ctx.organizationId);
    if (!scope.viewAll) query = query.eq('id', ctx.userId);
    const response = await query.order('full_name').order('id').limit(1000);
    const data = requireCompleteCommercialRows(response.data, response.count, response.error);
    if (
        data.some(
            (user) =>
                user.organization_id !== ctx.organizationId ||
                (!scope.viewAll && user.id !== ctx.userId),
        )
    ) {
        throw new Error('Metas indisponíveis.');
    }

    return data.map((user) => ({
        id: user.id,
        name: user.full_name,
        email: user.email,
        role: user.role,
        avatar: user.avatar_url || user.full_name?.charAt(0).toUpperCase(),
        monthly_goal: user.monthly_goal,
        yearly_goal: user.yearly_goal,
        quarterly_goals: (user.quarterly_goals ?? null) as unknown as QuarterlyGoals | null,
        commission_rules: (user.commission_rules ?? null) as unknown as CommissionRules | null,
        status: user.status,
    }));
}

export async function updateUserGoals(userId: string, data: Partial<UserGoalData>) {
    const { organizationId } = await requirePermission('goals:manage');
    const supabase = createAdminClient();
    const payload = validateGoalMutation(data);
    if (!payload) return { success: false, error: 'Campos de metas ou comissões inválidos.' };
    const { data: saved, error } = await supabase
        .from('profiles')
        .update(payload as Database['public']['Tables']['profiles']['Update'])
        .eq('id', userId)
        .eq('organization_id', organizationId)
        .select('id')
        .maybeSingle();
    if (error || !saved) return { success: false, error: 'Não foi possível processar a meta.' };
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

    if (error || !data) return [];
    return data.map((c) => ({
        ...(c as Campaign),
        start_date: c.start_date,
        end_date: c.end_date,
    }));
}

export async function createCampaign(campaign: Partial<Campaign>) {
    const { organizationId } = await requirePermission('goals:manage');
    const supabase = createAdminClient();
    const payload = validateCampaignMutation(campaign);
    if (!payload?.name) return { success: false, error: 'Campos da campanha inválidos.' };
    const { error } = await supabase
        .from('campaigns')
        .insert([{ ...payload, organization_id: organizationId }]);
    if (error) return { success: false, error: 'Não foi possível processar a meta.' };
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
        .select('id')
        .maybeSingle();
    if (error || !saved) return { success: false, error: 'Não foi possível processar a meta.' };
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
        .select('id')
        .maybeSingle();
    if (error || !deleted) return { success: false, error: 'Não foi possível processar a meta.' };
    return { success: true };
}

export async function getScenarios(userId: string): Promise<Scenario[]> {
    const { userId: actorId } = await requireSessionContext();
    if (actorId !== userId) throw new Error('Acesso negado ao cenário.');
    const { data, error } = await createAdminClient()
        .from('scenarios')
        .select('*')
        .eq('user_id', actorId)
        .order('created_at', { ascending: false });
    if (error) throw new Error('Não foi possível carregar os cenários.');
    return data as Scenario[];
}

export async function saveScenario(scenario: Partial<Scenario>) {
    const { userId, organizationId } = await requireSessionContext();
    if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario) || !scenario.name?.trim()) {
        return { success: false, error: 'Cenário inválido.' };
    }
    const fields = [
        'name',
        'fixed_costs',
        'variable_costs',
        'desired_margin',
        'headcount',
        'staff',
        'quarterly_percentages',
        'payroll_tax',
        'revenue_goal',
        'input_goal_value',
        'goal_mode',
    ];
    const payload = Object.fromEntries(
        Object.entries(scenario).filter(([key, value]) => fields.includes(key) && value !== undefined),
    );
    const { data, error } = await createAdminClient().rpc('crm_save_personal_scenario', {
        p_org: organizationId,
        p_actor: userId,
        p_fields: payload,
    });
    if (error || !data?.id) return { success: false, error: 'Não foi possível salvar o cenário.' };
    return { success: true };
}

export async function deleteScenario(id: string) {
    const { userId } = await requireSessionContext();
    const { data: deleted, error } = await createAdminClient()
        .from('scenarios')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .select('id')
        .maybeSingle();
    if (error || !deleted) return { success: false, error: 'Não foi possível excluir o cenário.' };
    return { success: true };
}

export async function applyScenarioToGoals(
    scenarioId: string,
    customWeights?: { user_id: string; weight: number }[],
) {
    const { organizationId, userId } = await requirePermission('goals:manage');
    const { data, error } = await createAdminClient().rpc('crm_apply_goals_atomic', {
        p_org: organizationId,
        p_actor: userId,
        p_scenario: scenarioId,
        p_weights: customWeights ?? null,
    });
    if (error || data?.success !== true || typeof data.updated !== 'number' || !Number.isInteger(data.updated) || data.updated <= 0) {
        return {
            success: false,
            error: commercialRpcError(error, 'Distribuição não confirmada. Recarregue e revise as metas.'),
        };
    }
    return { success: true };
}

export async function getCommissionDeals() {
    const ctx = await requireSessionContext();
    const db = createAdminClient();
    const scope = await readCommercialScope(db, ctx);
    let query = db
        .from('deals')
        .select('*,deal_products(*),customer:accounts!deals_account_id_fkey(id,organization_id,name)', {
            count: 'exact',
        })
        .eq('organization_id', ctx.organizationId)
        .eq('stage', 'won');
    if (!scope.viewAll) query = query.eq('owner_id', ctx.userId);
    const response = await query.order('won_at', { ascending: false }).order('id', { ascending: false }).limit(1000);
    const data = requireCompleteCommercialRows(response.data, response.count, response.error);
    if (
        data.some(
            (d: Record<string, unknown>) =>
                d.organization_id !== ctx.organizationId ||
                (!scope.viewAll && d.owner_id !== ctx.userId) ||
                (d.account_id != null &&
                    (!d.customer ||
                        (d.customer as Record<string, unknown>).id !== d.account_id ||
                        (d.customer as Record<string, unknown>).organization_id !== ctx.organizationId)) ||
                !Array.isArray(d.deal_products) ||
                d.deal_products.some(
                    (item: Record<string, unknown>) =>
                        item.organization_id !== ctx.organizationId || item.deal_id !== d.id,
                ),
        )
    ) {
        throw new Error('Vínculos de comissão inconsistentes.');
    }
    return data;
}

export async function updateDealCommissionStatus(dealId: string, updates: unknown) {
    const { organizationId, userId } = await requirePermission('goals:manage');
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
        return { success: false, error: 'Alteração de comissão inválida.' };
    }
    const request = updates as Record<string, unknown>;
    if (
        Object.keys(request).some((k) => !['commission_status', 'expected_status'].includes(k)) ||
        !['paid', 'pending'].includes(String(request.commission_status)) ||
        !['paid', 'pending'].includes(String(request.expected_status))
    ) {
        return { success: false, error: 'Alteração de comissão inválida.' };
    }
    const supabase = createAdminClient();
    const { data: snapshot, error: readError } = await supabase.rpc('crm_commission_snapshot', {
        p_org: organizationId,
        p_actor: userId,
        p_deal: dealId,
    });
    if (
        readError ||
        !snapshot?.deal ||
        typeof snapshot.token !== 'string' ||
        snapshot.status !== request.expected_status
    ) {
        return {
            success: false,
            error: commercialRpcError(readError, 'Comissão alterada ou indisponível. Recarregue e revise.'),
        };
    }
    let value: number | null = null;
    if (request.commission_status === 'paid') {
        if (snapshot.status === 'paid') {
            value = frozenCommissionValue(snapshot.value);
            if (value === null) {
                return { success: false, error: 'Comissão paga sem valor confirmado. Revise o histórico.' };
            }
        } else {
            const deal = snapshot.deal && typeof snapshot.deal === 'object' && !Array.isArray(snapshot.deal)
                ? (snapshot.deal as Record<string, unknown>)
                : null;
            const dealProducts = Array.isArray(deal?.deal_products)
                ? (deal.deal_products as Record<string, unknown>[])
                : null;
            if (
                !deal ||
                !dealProducts ||
                !dealProducts.length ||
                dealProducts.some(
                    (p) =>
                        p.organization_id !== organizationId ||
                        p.quantity == null ||
                        Number(p.quantity) <= 0 ||
                        !Number.isFinite(Number(p.quantity)) ||
                        p.unit_price == null ||
                        Number(p.unit_price) < 0 ||
                        !Number.isFinite(Number(p.unit_price)) ||
                        p.cost == null ||
                        Number(p.cost) < 0 ||
                        !Number.isFinite(Number(p.cost)),
                ) ||
                (deal.commission_deduction != null &&
                    (!Number.isFinite(Number(deal.commission_deduction)) ||
                        Number(deal.commission_deduction) < 0 ||
                        Number(deal.commission_deduction) > 100))
            ) {
                return { success: false, error: 'Dados insuficientes para calcular a comissão.' };
            }
            value = calculateDealCommission(
                deal as Partial<Deal>,
                snapshot.rules as Profile['commission_rules'] | string | null,
                0,
            ).commission;
            if (!Number.isFinite(value)) return { success: false, error: 'Comissão inválida.' };
        }
    }
    const { data: saved, error } = await supabase.rpc('crm_commit_commission', {
        p_org: organizationId,
        p_actor: userId,
        p_deal: dealId,
        p_token: snapshot.token,
        p_target: request.commission_status,
        p_value: value,
    });
    if (error || saved?.success !== true || saved.status !== request.commission_status) {
        return {
            success: false,
            error: commercialRpcError(error, 'Comissão não atualizada. Recarregue e revise.'),
        };
    }
    return { success: true };
}
