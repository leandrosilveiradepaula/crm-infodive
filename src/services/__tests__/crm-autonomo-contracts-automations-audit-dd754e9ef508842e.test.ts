import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationService } from '../AutomationService';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));

const org = '11111111-1111-4111-8111-111111111111';
const actor = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';

function execution(index: number) {
    return {
        id: `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`,
        status: 'success', trigger: 'deal_created', executed_at: '2026-12-01T10:00:00Z',
        action_count: 1, reason: null, scheduled_for: null,
    };
}

function receipt(history: ReturnType<typeof execution>[], total: number, failures = 0) {
    return {
        data: {
            success: true, history,
            automation: {
                id, organization_id: org, name: 'Follow up', enabled: true, runtime_state: 'ready',
                revision: 'a'.repeat(64), trigger: { type: 'deal_created' }, conditions: [],
                actions: [{ type: 'create_task', config: { title: 'Follow up' } }],
                execution_count: total, success_count: total - failures, failure_count: failures, skipped_count: 0,
            },
        },
        error: null,
    };
}

beforeEach(() => rpc.mockReset());

describe('automation history page and counters', () => {
    it('retries a short page with the same scope and returns the complete fresh receipt', async () => {
        const newest = execution(2);
        const older = execution(1);
        rpc.mockResolvedValueOnce(receipt([older], 2))
            .mockResolvedValueOnce(receipt([newest, older], 2));

        const result = await AutomationService.getHistory(actor, org, id);
        expect(result.automation.executionCount).toBe(2);
        expect(result.history.map(row => row.id)).toEqual([newest.id, older.id]);
        expect(rpc.mock.calls).toEqual(Array.from({ length: 2 }, () => [
            'crm_read_automations', { p_org: org, p_actor: actor, p_id: id },
        ]));
    });

    it('rejects persistent truncation after one retry', async () => {
        rpc.mockResolvedValue(receipt([], 1));
        await expect(AutomationService.getHistory(actor, org, id)).rejects.toThrow('Histórico inconsistente.');
        expect(rpc).toHaveBeenCalledTimes(2);
    });

    it('rejects a status count greater than the corresponding counter', async () => {
        rpc.mockResolvedValueOnce(receipt([execution(1)], 1, 1));
        await expect(AutomationService.getHistory(actor, org, id)).rejects.toThrow('Histórico inconsistente.');
        expect(rpc).toHaveBeenCalledTimes(1);
    });

    it('accepts the bounded page of 100 rows when there are older executions', async () => {
        rpc.mockResolvedValueOnce(receipt(Array.from({ length: 100 }, (_, i) => execution(101 - i)), 101, 1));
        const result = await AutomationService.getHistory(actor, org, id);
        expect(result.history).toHaveLength(100);
        expect(result.automation).toMatchObject({ executionCount: 101, failureCount: 1 });
        expect(rpc).toHaveBeenCalledTimes(1);
    });
});
