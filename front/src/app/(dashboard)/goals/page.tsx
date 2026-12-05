import { Suspense } from 'react';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { GoalsClientPage } from './client-page';
import { getUsersWithGoals, getCampaigns, getScenarios, getCommissionDeals } from '@crm/back/api/goals';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import type { Deal } from '@/types/deal';
import type { UserGoalData } from '@/types/goal';

export default async function GoalsPage() {
    const { userId, rawUsers, campaigns, scenarios, deals } = await runWithNextContext(async () => {
        const { userId } = await requireSessionContext();

        const [rawUsers, campaigns, scenarios, deals] = await Promise.all([
            getUsersWithGoals(),
            getCampaigns(),
            getScenarios(userId),
            getCommissionDeals()
        ]);

        return { userId, rawUsers, campaigns, scenarios, deals };
    });

    // Transform raw users to match UserGoalData
    const userData: UserGoalData[] = rawUsers.map((u) => ({
        user_id: u.id,
        name: u.name ?? undefined,
        role: u.role,
        avatar: u.avatar,
        monthly_goal: u.monthly_goal ?? 0,
        yearly_goal: u.yearly_goal ?? 0,
        quarterly_goals: u.quarterly_goals as unknown as UserGoalData['quarterly_goals'],
        commission_rules: u.commission_rules as unknown as UserGoalData['commission_rules']
    }));

    // Transform deals to match specific requirements if needed, or just pass
    const statementDeals: Deal[] = (deals as unknown as Deal[]).map((d) => ({
        ...d,
        deal_products: d.deal_products || [] // Ensure array
    }));

    return (
        <Suspense fallback={<div className="flex h-screen items-center justify-center"><LoadingSpinner /></div>}>
            <GoalsClientPage
                userData={userData}
                campaigns={campaigns}
                scenarios={scenarios}
                statementDeals={statementDeals}
                currentUserId={userId}
            />
        </Suspense>
    );
}
