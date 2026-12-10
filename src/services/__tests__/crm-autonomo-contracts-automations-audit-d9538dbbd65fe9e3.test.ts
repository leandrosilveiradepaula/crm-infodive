import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationService } from '../AutomationService';
import { getAutomationHistory } from '../../app/(dashboard)/automations/actions';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn() }));
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('../../lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const org = '11111111-1111-4111-8111-111111111111';
const actor = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';
const oldTime = '2026-12-01T10:00:00.123456+00:00';
const newTime = '2026-12-01T10:00:00.123457+00:00';

function execution(index: number, executedAt = oldTime) {
    return {
        id: `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`,
        status: 'success', trigger: 'deal_created', executed_at: executedAt,
        action_count: 1, reason: null, scheduled_for: null,
    };
}
function receipt(history: ReturnType<typeof execution>[], total: number, lastRun: string) {
    return {
        data: {
            success: true, history,
            automation: {
                id, organization_id: org, name: 'Follow up', enabled: true, runtime_state: 'ready',
                revision: 'a'.repeat(64), trigger: { type: 'deal_created', config: {} }, conditions: [],
                actions: [{ type: 'create_task', config: { title: 'Follow up' } }],
                execution_count: total, success_count: total, failure_count: 0, skipped_count: 0,
                last_run_at: lastRun,
            },
        }, error: null,
    };
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ userId: actor, organizationId: org });
});

describe('automation history snapshot across the 100-row limit', () => {
    const stalePage = Array.from({ length: 100 }, (_, i) => execution(100 - i));
    const currentPage = [execution(101, newTime), ...stalePage.slice(0, 99)];

    it('retries a full stale page and returns the latest execution and counters to the caller', async () => {
        mocks.rpc.mockResolvedValueOnce(receipt(stalePage, 101, newTime))
            .mockResolvedValueOnce(receipt(currentPage, 101, newTime));
        const result = await getAutomationHistory(id.toUpperCase());
        expect(result.automation).toMatchObject({ executionCount: 101, lastRun: newTime });
        expect(result.history).toHaveLength(100);
        expect(result.history[0]).toMatchObject({ id: currentPage[0].id, executedAt: newTime });
        expect(mocks.rpc.mock.calls).toEqual(Array.from({ length: 2 }, () => [
            'crm_read_automations', { p_org: org, p_actor: actor, p_id: id },
        ]));
    });

    it('fails rather than presenting a persistently stale full page as the latest', async () => {
        mocks.rpc.mockResolvedValue(receipt(stalePage, 101, newTime));
        await expect(AutomationService.getHistory(actor, org, id)).rejects.toThrow('Histórico inconsistente.');
        expect(mocks.rpc).toHaveBeenCalledTimes(2);
    });

    it('does not retry a consistent full page, even with older executions outside the limit', async () => {
        mocks.rpc.mockResolvedValueOnce(receipt(currentPage, 101, newTime));
        const result = await AutomationService.getHistory(actor, org, id);
        expect(result.history.map(row => row.id)).toEqual(currentPage.map(row => row.id));
        expect(mocks.rpc).toHaveBeenCalledTimes(1);
    });

    it('also retries a same-length stale page below the limit', async () => {
        mocks.rpc.mockResolvedValueOnce(receipt([execution(1)], 1, newTime))
            .mockResolvedValueOnce(receipt([execution(2, newTime)], 1, newTime));
        const result = await AutomationService.getHistory(actor, org, id);
        expect(result.history[0].id).toBe(execution(2).id);
        expect(mocks.rpc).toHaveBeenCalledTimes(2);
    });
});
