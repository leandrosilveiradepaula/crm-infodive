import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationService } from '../AutomationService';
import { ContractService } from '../ContractService';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const upperOrg = org.toUpperCase();
const foreignOrg = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const version = 'a'.repeat(64);
const contract = {
    id, organization_id: org, title: 'Draft', company_name: 'Company', value: 10,
    status: 'draft', type: 'service', version_token: version, acceptance: null,
};
const automation = {
    id, organization_id: org, name: 'Follow up', enabled: false, runtime_state: 'ready',
    revision: version, trigger: { type: 'deal_created' }, conditions: [], actions: [],
    execution_count: 0, success_count: 0, failure_count: 0, skipped_count: 0,
};

beforeEach(() => rpc.mockReset());

describe('canonical organization identity in commercial receipts', () => {
    it('accepts the same uppercase organization on contract list, detail and mutation', async () => {
        rpc.mockResolvedValueOnce({ data: { success: true, contracts: [contract], count: 1, can_create_standalone: true }, error: null });
        await expect(ContractService.getWorkspace(actor, upperOrg)).resolves.toMatchObject({ contracts: [{ id }] });
        expect(rpc).toHaveBeenNthCalledWith(1, 'crm_read_contracts', { p_org: upperOrg, p_actor: actor, p_id: null });

        rpc.mockResolvedValueOnce({ data: { success: true, contract }, error: null });
        await expect(ContractService.getContract(actor, upperOrg, id)).resolves.toMatchObject({ id });
        expect(rpc).toHaveBeenNthCalledWith(2, 'crm_read_contracts', { p_org: upperOrg, p_actor: actor, p_id: id });

        rpc.mockResolvedValueOnce({ data: { success: true, id, contract }, error: null });
        await expect(ContractService.updateContract(actor, upperOrg, id, version, { title: 'Draft' })).resolves.toMatchObject({ id });
        expect(rpc).toHaveBeenNthCalledWith(3, 'crm_mutate_contract_atomic', {
            p_org: upperOrg, p_actor: actor, p_mode: 'update', p_id: id, p_version: version, p_fields: { title: 'Draft' },
        });
    });

    it('accepts the same uppercase organization on automation list, history and mutation', async () => {
        rpc.mockResolvedValueOnce({ data: { success: true, automations: [automation], count: 1, can_manage: true }, error: null });
        await expect(AutomationService.getWorkspace(actor, upperOrg)).resolves.toMatchObject({ automations: [{ id }] });
        expect(rpc).toHaveBeenNthCalledWith(1, 'crm_read_automations', { p_org: upperOrg, p_actor: actor, p_id: null });

        rpc.mockResolvedValueOnce({ data: { success: true, automation, history: [] }, error: null });
        await expect(AutomationService.getHistory(actor, upperOrg, id)).resolves.toMatchObject({ automation: { id }, history: [] });
        expect(rpc).toHaveBeenNthCalledWith(2, 'crm_read_automations', { p_org: upperOrg, p_actor: actor, p_id: id });

        rpc.mockResolvedValueOnce({ data: { success: true, id, automation }, error: null });
        await expect(AutomationService.toggleAutomation(actor, id, upperOrg, false, version)).resolves.toMatchObject({ success: true, data: { id } });
        expect(rpc).toHaveBeenNthCalledWith(3, 'crm_mutate_automation', {
            p_org: upperOrg, p_actor: actor, p_mode: 'toggle', p_id: id, p_revision: version, p_fields: { enabled: false },
        });
    });

    it('still rejects a different organization in contract receipts', async () => {
        rpc.mockResolvedValueOnce({ data: { success: true, contract: { ...contract, organization_id: foreignOrg } }, error: null });
        await expect(ContractService.getContract(actor, upperOrg, id)).rejects.toThrow('Resposta de contrato inválida.');
        rpc.mockResolvedValueOnce({ data: { success: true, id, contract: { ...contract, organization_id: foreignOrg } }, error: null });
        await expect(ContractService.updateContract(actor, upperOrg, id, version, { title: 'Draft' })).rejects.toThrow('Resposta de contrato inválida.');
    });

    it('still rejects a different organization in automation receipts', async () => {
        rpc.mockResolvedValueOnce({ data: { success: true, automation: { ...automation, organization_id: foreignOrg }, history: [] }, error: null });
        await expect(AutomationService.getHistory(actor, upperOrg, id)).rejects.toThrow('Resposta de automação inválida.');
        rpc.mockResolvedValueOnce({ data: { success: true, id, automation: { ...automation, organization_id: foreignOrg } }, error: null });
        await expect(AutomationService.toggleAutomation(actor, id, upperOrg, false, version)).resolves.toMatchObject({ success: false, error: 'Resposta de automação inválida.' });
    });
});
