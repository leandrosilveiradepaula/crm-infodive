import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContract, updateContract } from '../../app/(dashboard)/contracts/actions';
import { createAutomation, updateAutomation } from '../../app/(dashboard)/automations/actions';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn(), revalidate: vi.fn() }));
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('../../lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const deal = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const version = 'a'.repeat(64);
const contract = {
    id, organization_id: org, title: 'New title', company_name: 'Company', value: 10,
    type: 'nda', status: 'draft', version_token: version, content_json: { text: 'Document' }, acceptance: null,
    deal_id: null, proposal_id: null,
};
const definition = {
    name: 'Follow up', description: 'Important', category: 'followup' as const,
    trigger: { type: 'deal_created' as const, config: {} }, conditions: [],
    actions: [{ type: 'create_task' as const, config: { title: 'Call', priority: 'high' as const } }],
};
const automation = {
    ...definition, id, organization_id: org, enabled: false, runtime_state: 'ready', revision: version,
    execution_count: 0, success_count: 0, failure_count: 0, skipped_count: 0,
};

beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ userId: actor, organizationId: org });
});

function contractReceipt(row: object) {
    mocks.rpc.mockResolvedValueOnce({ data: { success: true, id, contract: row }, error: null });
}
function automationReceipt(row: object) {
    mocks.rpc.mockResolvedValueOnce({ data: { success: true, id, automation: row }, error: null });
}

describe('mutation receipts confirm submitted document fields', () => {
    it.each([
        ['title', { title: 'Old title' }],
        ['type', { type: 'service' }],
        ['company', { company_name: 'Other company' }],
    ])('does not report an update when %s was not persisted', async (_field, patch) => {
        contractReceipt({ ...contract, ...patch });
        const result = await updateContract(id, { title: 'New title', type: 'nda', company: 'Company' }, version);
        expect(result).toEqual({ success: false, error: 'Atualização do rascunho não confirmada.' });
        expect(mocks.revalidate).not.toHaveBeenCalled();
        expect(mocks.rpc).toHaveBeenCalledWith('crm_mutate_contract_atomic', expect.objectContaining({
            p_org: org, p_actor: actor, p_id: id, p_mode: 'update',
        }));
    });

    it('rejects a creation receipt linked to a different deal', async () => {
        contractReceipt({ ...contract, deal_id: id });
        const result = await createContract({ title: 'New title', type: 'nda', dealId: deal });
        expect(result).toEqual({ success: false, error: 'Criação do rascunho não confirmada.' });
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it('rejects a creation receipt linked to a different proposal', async () => {
        contractReceipt({ ...contract, deal_id: deal, proposal_id: id });
        const result = await createContract({ title: 'New title', dealId: deal, proposalId: deal });
        expect(result).toEqual({ success: false, error: 'Criação do rascunho não confirmada.' });
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it('preserves spaces before a trailing newline, as PostgreSQL btrim does', async () => {
        contractReceipt({ ...contract, title: 'New title \n' });
        expect(await updateContract(id, { title: ' New title \n' }, version)).toMatchObject({ success: true });
    });

    it('accepts a standalone update with the database-rounded amount', async () => {
        contractReceipt({ ...contract, value: 10.13 });
        const result = await updateContract(id, { title: ' New title ', company: ' Company ', type: 'nda', value: 10.125 }, version);
        expect(result).toMatchObject({ success: true, data: { value: 10.13 } });
        expect(mocks.revalidate).toHaveBeenCalledWith('/contracts');
    });

    it('accepts PostgreSQL space trimming and a linked deal’s authoritative company and amount', async () => {
        contractReceipt({ ...contract, deal_id: deal, company_name: 'Deal company', value: 123.46 });
        const result = await createContract({ title: ' New title ', type: 'nda', dealId: deal.toUpperCase(), company: 'Ignored', value: 1 });
        expect(result).toMatchObject({ success: true, data: { dealId: deal, company: 'Deal company', value: 123.46 } });
        expect(mocks.revalidate).toHaveBeenCalledWith('/contracts');
    });
});

describe('automation receipts confirm the saved definition', () => {
    it.each([
        ['name', { name: 'Old name' }],
        ['description', { description: 'Old description' }],
        ['category', { category: 'custom' }],
        ['trigger', { trigger: { type: 'deal_moved', config: {} } }],
        ['conditions', { conditions: [{ field: 'stage', operator: 'equals', value: 'won', logic: 'AND' }] }],
        ['action config', { actions: [{ type: 'create_task', config: { title: 'Wrong task', priority: 'high' } }] }],
    ])('does not report a saved flow when %s differs', async (_field, patch) => {
        automationReceipt({ ...automation, ...patch });
        const result = await updateAutomation(id, { ...definition, revision: version });
        expect(result).toEqual({ success: false, error: 'Estado da automação não confirmado.' });
        expect(mocks.revalidate).not.toHaveBeenCalled();
        expect(mocks.rpc).toHaveBeenCalledWith('crm_mutate_automation', expect.objectContaining({
            p_org: org, p_actor: actor, p_id: id, p_mode: 'update',
        }));
    });

    it('preserves spaces before a trailing newline in a name', async () => {
        automationReceipt({ ...automation, name: 'Follow up \n' });
        expect(await createAutomation({ ...definition, name: ' Follow up \n' })).toMatchObject({ success: true });
    });

    it('checks creation too and accepts reordered JSON object keys and trimmed names', async () => {
        automationReceipt({ ...automation, actions: [{ type: 'create_task', config: { title: 'Different' } }] });
        expect(await createAutomation(definition)).toEqual({ success: false, error: 'Estado da automação não confirmado.' });
        expect(mocks.revalidate).not.toHaveBeenCalled();

        automationReceipt({ ...automation, actions: [{ config: { priority: 'high', title: 'Call' }, type: 'create_task' }] });
        expect(await createAutomation({ ...definition, name: ' Follow up ' })).toMatchObject({ success: true, data: { id } });
        expect(mocks.revalidate).toHaveBeenCalledWith('/automations');
    });
});
