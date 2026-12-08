import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationService } from '../AutomationService';
import { ContractService } from '../ContractService';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const version = 'a'.repeat(64);
const contract = {
    id, organization_id: org, title: 'Draft', company_name: 'Company', value: 10,
    status: 'draft', type: 'service', version_token: version, acceptance: null,
};
const automation = {
    id, organization_id: org, name: 'Follow up', enabled: true, runtime_state: 'ready',
    revision: version, trigger: { type: 'deal_created' }, actions: [], conditions: [],
    execution_count: 1, success_count: 0, failure_count: 1, skipped_count: 0,
};

beforeEach(() => rpc.mockReset());

describe('commercial RPC receipts', () => {
    it('matches canonical contract IDs returned by PostgreSQL on read and deletion', async () => {
        rpc.mockResolvedValueOnce({ data: { success: true, contract }, error: null });
        await expect(ContractService.getContract(actor, org, id.toUpperCase())).resolves.toMatchObject({ id });
        expect(rpc).toHaveBeenNthCalledWith(1, 'crm_read_contracts', { p_org: org, p_actor: actor, p_id: id });

        rpc.mockResolvedValueOnce({ data: { success: true, id }, error: null });
        await expect(ContractService.deleteContract(actor, org, id.toUpperCase(), version)).resolves.toBe(true);
        expect(rpc).toHaveBeenNthCalledWith(2, 'crm_mutate_contract_atomic', {
            p_org: org, p_actor: actor, p_id: id, p_mode: 'delete', p_version: version, p_fields: {},
        });
    });

    it('rejects acceptance with a non-string hash even if it coerces to a valid digest', async () => {
        const signed = {
            ...contract, status: 'signed', acceptance: {
                actor_name: 'Reviewer', actor_role: 'manager', accepted_at: '2026-11-30T12:00:00Z',
                document_hash: [version], matches_document: true,
            },
        };
        rpc.mockResolvedValueOnce({ data: { success: true, id, contract: signed }, error: null });
        await expect(ContractService.acceptContract(actor, org, id, version, true))
            .rejects.toThrow('Comprovante de aceite inválido.');
        rpc.mockResolvedValueOnce({
            data: { success: true, id, contract: { ...signed, acceptance: { ...signed.acceptance, document_hash: version } } },
            error: null,
        });
        await expect(ContractService.acceptContract(actor, org, id, version, true))
            .resolves.toMatchObject({ acceptance: { documentHash: version, matchesDocument: true } });
    });

    function failedExecution(reason: unknown) {
        rpc.mockResolvedValueOnce({
            data: { success: true, automation, history: [{
                id, status: 'failed', trigger: 'deal_created', executed_at: '2026-11-30T12:00:00Z',
                action_count: 0, reason, scheduled_for: null,
            }] },
            error: null,
        });
    }

    it.each([null, undefined, 17])('rejects failed history without a string reason (%s)', async reason => {
        failedExecution(reason);
        await expect(AutomationService.getHistory(actor, org, id)).rejects.toThrow('Recibo de execução inválido.');
    });

    it.each([
        ['task_write_failed', 'Não foi possível gravar todas as tarefas.'],
        ['constructor', 'Execução não concluída.'],
    ])('renders a safe reason for %s', async (reason, message) => {
        failedExecution(reason);
        await expect(AutomationService.getHistory(actor, org, id)).resolves.toMatchObject({
            history: [{ id, automationId: id, status: 'failed', actionCount: 0, error: message }],
        });
    });
});
