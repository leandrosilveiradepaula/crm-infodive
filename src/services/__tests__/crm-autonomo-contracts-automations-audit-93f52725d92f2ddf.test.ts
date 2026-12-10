import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContract, updateContract } from '../../app/(dashboard)/contracts/actions';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn(), revalidate: vi.fn() }));
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('../../lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const deal = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const version = 'a'.repeat(64);
const draft = {
    id, organization_id: org, title: 'Draft', company_name: 'Company', value: 25,
    status: 'draft', type: 'service', version_token: version, deal_id: null as string | null,
    proposal_id: null, content_json: { text: 'Document' }, acceptance: null,
};

function receipt(row: typeof draft) {
    mocks.rpc.mockResolvedValueOnce({ data: { success: true, id, contract: row }, error: null });
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ userId: actor, organizationId: org });
});

describe('standalone contract amount receipt', () => {
    it.each(['create', 'update'] as const)('rejects an unpersisted amount on %s', async mode => {
        receipt(draft);
        const result = mode === 'create'
            ? await createContract({ title: 'Draft', company: 'Company', value: 100 })
            : await updateContract(id, { value: 100 }, version);
        expect(result).toEqual({ success: false, error: mode === 'create'
            ? 'Criação do rascunho não confirmada.' : 'Atualização do rascunho não confirmada.' });
        expect(mocks.revalidate).not.toHaveBeenCalled();
        expect(mocks.rpc).toHaveBeenCalledWith('crm_mutate_contract_atomic', expect.objectContaining({
            p_org: org, p_actor: actor, p_mode: mode, p_fields: expect.objectContaining({ value: 100 }),
        }));
    });

    it.each([null, undefined])('does not turn a missing receipt amount %s into zero', async value => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, id, contract: { ...draft, value } }, error: null });
        await expect(updateContract(id, { value: 0 }, version)).resolves.toEqual({
            success: false, error: 'Resposta de contrato inválida.',
        });
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it.each([
        [10.125, 10.13], [1.005, 1.01], [1.004, 1], [0.005, 0.01],
        [1e-7, 0], [1e2, 100], [9999999999999.99, 9999999999999.99],
    ])('accepts PostgreSQL rounding of %s to %s', async (value, stored) => {
        receipt({ ...draft, value: stored });
        await expect(updateContract(id, { value }, version)).resolves.toMatchObject({ success: true, data: { value: stored } });
        expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/contracts');
    });

    it('uses the opportunity amount, not the submitted amount, for a linked creation', async () => {
        receipt({ ...draft, deal_id: deal, value: 500 });
        await expect(createContract({ title: 'Draft', dealId: deal, value: 100 })).resolves.toMatchObject({
            success: true, data: { dealId: deal, value: 500 },
        });
        expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/contracts');
    });
});
