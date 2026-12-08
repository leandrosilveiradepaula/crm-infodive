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

describe('RPC boundary types and automation identity', () => {
    it('uses PostgreSQL canonical identity in automation history and mutation', async () => {
        rpc.mockResolvedValueOnce({
            data: { success: true, automation, history: [{
                id, status: 'failed', trigger: 'deal_created', executed_at: '2026-11-30T12:00:00Z',
                action_count: 0, reason: 'task_write_failed', scheduled_for: null,
            }] }, error: null,
        });
        await expect(AutomationService.getHistory(actor, org, id.toUpperCase())).resolves.toMatchObject({
            automation: { id }, history: [{ automationId: id }],
        });
        expect(rpc).toHaveBeenNthCalledWith(1, 'crm_read_automations', { p_org: org, p_actor: actor, p_id: id });

        rpc.mockResolvedValueOnce({ data: { success: true, id, automation: { ...automation, enabled: false } }, error: null });
        await expect(AutomationService.toggleAutomation(actor, id.toUpperCase(), org, false, version))
            .resolves.toMatchObject({ success: true, data: { id, enabled: false } });
        expect(rpc).toHaveBeenNthCalledWith(2, 'crm_mutate_automation', {
            p_org: org, p_actor: actor, p_mode: 'toggle', p_id: id, p_revision: version, p_fields: { enabled: false },
        });
    });

    it.each([{ id: [id] }, { revision: [version] }, { actions: [null] },
        { actions: [{ type: 'create_task', config: [] }] }])('rejects malformed ready automation %j', async patch => {
        rpc.mockResolvedValueOnce({
            data: { success: true, automations: [{ ...automation, ...patch }], count: 1, can_manage: true },
            error: null,
        });
        await expect(AutomationService.getWorkspace(actor, org)).rejects.toThrow('Resposta de automação inválida.');
    });

    it('keeps legacy automations readable when stored actions are malformed', async () => {
        rpc.mockResolvedValueOnce({
            data: { success: true, count: 1, can_manage: true, automations: [{
                ...automation, enabled: false, runtime_state: 'legacy',
                actions: [null, { type: 'send_email', config: { templateId: id } }],
            }] }, error: null,
        });
        await expect(AutomationService.getWorkspace(actor, org)).resolves.toMatchObject({
            automations: [{ runtimeState: 'legacy', enabled: false, actions: [{ type: 'send_email' }] }],
        });
    });

    it('rejects a coercible automation revision before sending a mutation', async () => {
        await expect(AutomationService.deleteAutomation(actor, id, org, [version] as unknown as string))
            .resolves.toMatchObject({ success: false });
        expect(rpc).not.toHaveBeenCalled();
    });

    it('rejects a coercible execution ID in history', async () => {
        rpc.mockResolvedValueOnce({
            data: { success: true, automation, history: [{
                id: [id], status: 'failed', trigger: 'deal_created', executed_at: '2026-11-30T12:00:00Z',
                action_count: 0, reason: 'task_write_failed', scheduled_for: null,
            }] }, error: null,
        });
        await expect(AutomationService.getHistory(actor, org, id)).rejects.toThrow('Execução inválida.');
    });

    it.each([{ id: [id] }, { value: false }, { value: [] }, { value: '10' },
        { value: 'NaN' }, { value: undefined }])('rejects malformed contract projection %j', async patch => {
        rpc.mockResolvedValueOnce({
            data: { success: true, contracts: [{ ...contract, ...patch }], count: 1, can_create_standalone: true },
            error: null,
        });
        await expect(ContractService.getWorkspace(actor, org)).rejects.toThrow('Resposta de contrato inválida.');
    });

    it.each([[null, 0], [-12.34, -12.34], [125.5, 125.5]])('maps stored contract amount %s to %s', async (value, expected) => {
        rpc.mockResolvedValueOnce({ data: { success: true, contract: { ...contract, value } }, error: null });
        await expect(ContractService.getContract(actor, org, id)).resolves.toMatchObject({ value: expected });
    });
});
