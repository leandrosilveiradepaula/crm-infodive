import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationService } from '../AutomationService';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const revision = 'a'.repeat(64);
const automation = {
    id, organization_id: org, name: 'Follow up', enabled: false, runtime_state: 'ready',
    revision, trigger: { type: 'deal_created' }, actions: [], conditions: [],
    execution_count: 0, success_count: 0, failure_count: 0, skipped_count: 0,
};

beforeEach(() => rpc.mockReset());

describe('automation mutation error boundary', () => {
    it.each([
        ['Error', new Error('private synthetic RPC detail')],
        ['null', null],
        ['string', 'private synthetic rejection'],
    ])('returns a generic error for a rejected RPC with %s', async (_label, rejection) => {
        rpc.mockRejectedValueOnce(rejection);
        await expect(AutomationService.toggleAutomation(actor, id, org, true, revision)).resolves.toEqual({
            success: false, error: 'Não foi possível salvar o fluxo.',
        });
        expect(rpc).toHaveBeenCalledOnce();
        expect(rpc).toHaveBeenCalledWith('crm_mutate_automation', {
            p_org: org, p_actor: actor, p_mode: 'toggle', p_id: id,
            p_revision: revision, p_fields: { enabled: true },
        });
    });

    it('rejects an invalid ID or revision without calling the RPC', async () => {
        await expect(AutomationService.deleteAutomation(actor, 'invalid', org, revision)).resolves.toEqual({
            success: false, error: 'Atualize o fluxo antes de continuar.',
        });
        await expect(AutomationService.deleteAutomation(actor, id, org, 'invalid')).resolves.toEqual({
            success: false, error: 'Atualize o fluxo antes de continuar.',
        });
        expect(rpc).not.toHaveBeenCalled();
    });

    it('translates a known structured RPC error', async () => {
        rpc.mockResolvedValueOnce({ data: null, error: { message: 'CRM_AUTOMATION_STALE' } });
        await expect(AutomationService.deleteAutomation(actor, id, org, revision)).resolves.toEqual({
            success: false, error: 'A configuração mudou. Atualize a página e revise.',
        });
    });

    it.each([
        [{ ...automation, organization_id: 'wrong' }, 'Resposta de automação inválida.'],
        [{ ...automation, actions: [null] }, 'Resposta de automação inválida.'],
        [{ ...automation, execution_count: -1 }, 'Contador de automação inválido.'],
        [{ ...automation, execution_count: 1 }, 'Histórico inconsistente.'],
        [{ ...automation, enabled: true }, 'Estado da automação não confirmado.'],
    ])('preserves the validation error for an inconsistent response', async (row, message) => {
        rpc.mockResolvedValueOnce({ data: { success: true, id, automation: row }, error: null });
        await expect(AutomationService.toggleAutomation(actor, id, org, false, revision)).resolves.toEqual({
            success: false, error: message,
        });
    });

    it('accepts a valid toggle receipt and sends canonical identity', async () => {
        rpc.mockResolvedValueOnce({ data: { success: true, id, automation }, error: null });
        await expect(AutomationService.toggleAutomation(actor, id.toUpperCase(), org, false, revision))
            .resolves.toMatchObject({ success: true, data: { id, enabled: false, runtimeState: 'ready' } });
        expect(rpc).toHaveBeenCalledWith('crm_mutate_automation', {
            p_org: org, p_actor: actor, p_mode: 'toggle', p_id: id,
            p_revision: revision, p_fields: { enabled: false },
        });
    });

    it('accepts a confirmed deletion and rejects an unconfirmed deletion', async () => {
        rpc.mockResolvedValueOnce({ data: { success: true, id, deleted: true }, error: null });
        await expect(AutomationService.deleteAutomation(actor, id, org, revision)).resolves.toEqual({ success: true });
        rpc.mockResolvedValueOnce({ data: { success: true, id, deleted: false }, error: null });
        await expect(AutomationService.deleteAutomation(actor, id, org, revision)).resolves.toEqual({
            success: false, error: 'Exclusão não confirmada.',
        });
    });
});
