import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { ScopedOrderRow } from '@crm/back/lib/commercial-read-scope';
import salesAlertsFixture from '../../../test/fixtures/characterization/commission/sales-alerts.cases.json';

const mocks = vi.hoisted(() => ({
    requireSessionContext: vi.fn<() => Promise<{ userId: string; organizationId: string }>>(),
    requirePermission: vi.fn<(permission: string) => Promise<{ userId: string; organizationId: string }>>(),
    createAdminClient: vi.fn<() => Record<string, unknown>>(),
    readCommercialScope: vi.fn<
        (db: unknown, ctx: { userId: string; organizationId: string }) => Promise<{
            userId: string;
            organizationId: string;
            viewAll: boolean;
        }>
    >(),
    readScopedOrderRows: vi.fn<
        (db: unknown, scope: unknown, filter?: Record<string, unknown>) => Promise<ScopedOrderRow[]>
    >(),
    logOperationalError: vi.fn<(operation: string, error?: unknown) => void>(),
}));

vi.mock('@crm/back/lib/auth-server', () => ({
    requireSessionContext: mocks.requireSessionContext,
}));

vi.mock('@crm/back/lib/server-authorization', () => ({
    requirePermission: mocks.requirePermission,
}));

vi.mock('@crm/back/lib/supabase/admin', () => ({
    createAdminClient: mocks.createAdminClient,
}));

vi.mock('@crm/back/lib/commercial-read-scope', () => ({
    readCommercialScope: mocks.readCommercialScope,
    readScopedOrderRows: mocks.readScopedOrderRows,
}));

vi.mock('@crm/back/lib/operational-telemetry', () => ({
    observeApi: vi.fn(async (_name: string, handler: () => Promise<Response>) => handler()),
    logOperationalError: mocks.logOperationalError,
}));

import { GET as salesAlertsGet } from '@/app/api/sales/alerts/route';

const TEST_ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';
const TEST_DEAL_ID = '33333333-3333-4333-8333-333333333333';
const TEST_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';

type FixtureCase = (typeof salesAlertsFixture.cases)[number];

function buildScopedOrderRow(fixtureCase: FixtureCase): ScopedOrderRow {
    const { order } = fixtureCase;
    return {
        id: order.id,
        organization_id: TEST_ORG_ID,
        deal_id: TEST_DEAL_ID,
        status: order.status,
        total_value: 25000,
        billing_entity: order.billing_entity,
        created_by: TEST_USER_ID,
        created_at: order.created_at,
        updated_at: order.updated_at,
        items: [],
        installments: order.installments.map((inst, index) => ({
            id: `70000000-0000-4000-8000-00000000000${index + 1}`,
            organization_id: TEST_ORG_ID,
            sales_order_id: order.id,
            status: inst.status,
            due_date: inst.due_date,
        })),
        deal: {
            id: TEST_DEAL_ID,
            organization_id: TEST_ORG_ID,
            title: order.dealTitle,
            customer: {
                id: TEST_ACCOUNT_ID,
                organization_id: TEST_ORG_ID,
                name: order.customerName,
            },
        },
    };
}

describe('Story 1.3 characterization — FR-24 Sales alerts (/api/sales/alerts)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(salesAlertsFixture.referenceNow));
        vi.clearAllMocks();

        const ctx = { userId: TEST_USER_ID, organizationId: TEST_ORG_ID };
        mocks.requireSessionContext.mockResolvedValue(ctx);
        mocks.createAdminClient.mockReturnValue({});
        mocks.readCommercialScope.mockResolvedValue({ ...ctx, viewAll: true });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each(salesAlertsFixture.cases)('case: $name', async (fixtureCase) => {
        mocks.readScopedOrderRows.mockResolvedValue([buildScopedOrderRow(fixtureCase)]);

        const response = await salesAlertsGet(
            new NextRequest('http://localhost:3000/api/sales/alerts'),
        );

        expect(response.status).toBe(200);
        expect(mocks.readScopedOrderRows).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ organizationId: TEST_ORG_ID, viewAll: true }),
            { activeOnly: true },
        );

        const payload = await response.json();
        expect(payload).toEqual({
            success: true,
            alerts: fixtureCase.expectedAlerts,
        });
    });
});
