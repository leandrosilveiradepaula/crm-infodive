import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createAutomation, updateAutomation, toggleAutomation, deleteAutomation,
} from '../../app/(dashboard)/automations/actions';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn(), revalidate: vi.fn() }));
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('../../lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const revision = 'a'.repeat(64);
const definition = {
    name: 'Follow up', description: '', category: 'custom' as const,
    trigger: { type: 'deal_created' as const, config: {} }, conditions: [],
    actions: [{ type: 'create_task' as const, config: { title: 'Call' } }], revision,
};
const row = {
    id, organization_id: org, name: definition.name, description: definition.description,
    category: definition.category, trigger: definition.trigger, conditions: definition.conditions,
    actions: definition.actions, enabled: false, runtime_state: 'ready', revision,
    execution_count: 0, success_count: 0, failure_count: 0, skipped_count: 0,
};
const mutations = [
    ['create', () => createAutomation(definition)],
    ['update', () => updateAutomation(id, definition)],
    ['toggle', () => toggleAutomation(id, false, revision)],
    ['delete', () => deleteAutomation(id, revision)],
] as const;
const failure = { success: false, error: 'Não foi possível salvar o fluxo.' };

beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ userId: actor, organizationId: org });
});

describe('automation action mutation boundaries', () => {
    it.each(mutations)('returns a safe structured failure when session lookup fails on %s', async (_mode, action) => {
        mocks.session.mockRejectedValueOnce(new Error('private synthetic session detail'));
        await expect(action()).resolves.toEqual(failure);
        expect(mocks.rpc).not.toHaveBeenCalled();
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it.each(mutations)('preserves a confirmed %s receipt and scoped RPC call', async (mode, action) => {
        const data = mode === 'delete'
            ? { success: true, id, deleted: true }
            : { success: true, id, automation: row };
        mocks.rpc.mockResolvedValueOnce({ data, error: null });
        const result = await action();
        expect(result.success).toBe(true);
        expect(mocks.rpc).toHaveBeenCalledOnce();
        expect(mocks.rpc.mock.calls[0]).toMatchObject(['crm_mutate_automation', {
            p_org: org, p_actor: actor, p_mode: mode,
        }]);
        expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/automations');
    });

    it('preserves mapped RPC failures without revalidating', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'CRM_AUTOMATION_STALE' } });
        await expect(deleteAutomation(id, revision)).resolves.toEqual({
            success: false, error: 'A configuração mudou. Atualize a página e revise.',
        });
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it('does not expose a cache exception after a confirmed mutation', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, id, deleted: true }, error: null });
        mocks.revalidate.mockImplementationOnce(() => { throw new Error('private synthetic cache detail'); });
        await expect(deleteAutomation(id, revision)).resolves.toEqual(failure);
        expect(mocks.rpc).toHaveBeenCalledOnce();
        expect(mocks.revalidate).toHaveBeenCalledOnce();
    });
});
