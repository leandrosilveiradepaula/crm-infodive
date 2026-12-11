import { createAdminClient } from '../lib/supabase/admin';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import { validateGoalMutation } from '../contracts/goal-mutation-validation';
import type { UserGoalData } from '../contracts/goal';
import type { CommissionRules, QuarterlyGoals } from '../contracts/user';
import type { Database } from '../contracts/database';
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
