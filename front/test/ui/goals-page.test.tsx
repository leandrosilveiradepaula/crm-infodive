import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getUsersWithGoals: vi.fn(),
    logOperationalError: vi.fn(),
}));

vi.mock('@crm/back/lib/auth-server', () => ({
    requireSessionContext: async () => ({ userId: 'synthetic-user', organizationId: 'synthetic-org' }),
}));
vi.mock('@crm/back/lib/operational-telemetry', () => ({ logOperationalError: mocks.logOperationalError }));
vi.mock('@/lib/next-request-adapter', () => ({ runWithNextContext: (work: () => unknown) => work() }));
vi.mock('@crm/back/api/goals', () => ({
    getUsersWithGoals: mocks.getUsersWithGoals,
    getCampaigns: async () => [],
    getScenarios: async () => [],
    getCommissionDeals: async () => [],
}));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock('@/api-clients/seller-goals', () => ({
    listSellerGoals: async () => [],
    getSellerGoalsSummary: async () => ({ totals: [], annual_mismatches: [] }),
    listGoalSellers: async () => [],
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import GoalsPage from '@/app/(dashboard)/goals/page';

describe('Goals page while other tabs still depend on the legacy database (Story 9.5)', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => cleanup());

    it('keeps the ported goals tab usable and says why a legacy tab is unavailable', async () => {
        const failure = new Error('legacy database offline');
        mocks.getUsersWithGoals.mockRejectedValue(failure);
        const user = userEvent.setup();

        render(await GoalsPage());

        expect(screen.getByRole('heading', { name: 'Visão Geral de Metas' })).toBeVisible();
        await user.click(screen.getByRole('tab', { name: /Regras de Comissão/ }));
        expect(screen.getByRole('alert')).toHaveTextContent('Esta seção ainda depende do banco antigo');
        expect(mocks.logOperationalError).toHaveBeenCalledWith('goals.page.legacy_data', failure);
    });
});
