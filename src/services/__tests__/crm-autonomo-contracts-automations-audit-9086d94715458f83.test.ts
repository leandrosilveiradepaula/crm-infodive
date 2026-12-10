import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    acceptContract, createContract, deleteContract, getContract, getContractWorkspace, updateContract,
} from '../../app/(dashboard)/contracts/actions';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn(), revalidate: vi.fn() }));
vi.mock('../../lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('../../lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const version = 'a'.repeat(64);
const row = {
    id, organization_id: org, title: 'Draft', company_name: 'Company', value: 10,
    status: 'draft', type: 'service', version_token: version, content_json: { text: 'Document' },
    acceptance: null,
};

beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ userId: actor, organizationId: org });
});

describe('contract action error boundaries', () => {
    const mutations = [
        ['create', () => createContract({ title: 'Draft' }), 'create'],
        ['update', () => updateContract(id, { title: 'Draft' }, version), 'update'],
        ['delete', () => deleteContract(id, version), 'delete'],
        ['accept', () => acceptContract(id, version, true), 'accept'],
    ] as const;

    it.each(mutations)('does not expose a rejected RPC in %s', async (_name, action, mode) => {
        mocks.rpc.mockRejectedValueOnce(new Error('private synthetic RPC detail'));
        await expect(action()).resolves.toEqual({ success: false, error: 'Não foi possível processar o contrato.' });
        expect(mocks.rpc).toHaveBeenCalledOnce();
        expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_org: org, p_actor: actor, p_mode: mode });
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it.each([null, 'private synthetic rejection'])('handles non-Error RPC rejections', async rejection => {
        mocks.rpc.mockRejectedValueOnce(rejection);
        await expect(deleteContract(id, version)).resolves.toEqual({ success: false, error: 'Não foi possível processar o contrato.' });
    });

    it('does not expose session or cache failures', async () => {
        mocks.session.mockRejectedValueOnce(new Error('private synthetic session detail'));
        await expect(deleteContract(id, version)).resolves.toEqual({ success: false, error: 'Não foi possível processar o contrato.' });
        expect(mocks.rpc).not.toHaveBeenCalled();

        mocks.rpc.mockResolvedValueOnce({ data: { success: true, id }, error: null });
        mocks.revalidate.mockImplementationOnce(() => { throw new Error('private synthetic cache detail'); });
        await expect(deleteContract(id, version)).resolves.toEqual({ success: false, error: 'Não foi possível processar o contrato.' });
    });

    it('retains expected validation, mapped errors and receipt failures', async () => {
        await expect(acceptContract(id, version, false)).resolves.toEqual({ success: false, error: 'Confirme expressamente o aceite interno.' });
        expect(mocks.rpc).not.toHaveBeenCalled();
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'CRM_CONTRACT_STALE' } });
        await expect(deleteContract(id, version)).resolves.toEqual({ success: false, error: 'Contrato alterado. Abra novamente antes de salvar.' });
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, id, contract: { ...row, organization_id: 'foreign' } }, error: null });
        await expect(updateContract(id, { title: 'Draft' }, version)).resolves.toEqual({ success: false, error: 'Resposta de contrato inválida.' });
        expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it('preserves a confirmed draft and revalidates', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, id, contract: row }, error: null });
        await expect(updateContract(id, { title: 'Draft' }, version)).resolves.toMatchObject({ success: true, data: { id, title: 'Draft' } });
        expect(mocks.rpc).toHaveBeenCalledWith('crm_mutate_contract_atomic', {
            p_org: org, p_actor: actor, p_mode: 'update', p_id: id, p_version: version, p_fields: { title: 'Draft' },
        });
        expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/contracts');
    });

    it('sanitizes unexpected read and session failures while preserving known read errors', async () => {
        mocks.rpc.mockRejectedValueOnce(new Error('private synthetic read detail'));
        await expect(getContract(id)).rejects.toThrow('Não foi possível abrir o contrato.');
        mocks.session.mockRejectedValueOnce(new Error('private synthetic session detail'));
        await expect(getContractWorkspace()).rejects.toThrow('Não foi possível carregar os contratos.');
        mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'CRM_CONTRACT_DENIED' } });
        await expect(getContract(id)).rejects.toThrow('Contrato não encontrado ou acesso negado.');
        expect(mocks.rpc).toHaveBeenCalledTimes(2);
    });

    it('preserves a confirmed detail read with server identity', async () => {
        mocks.rpc.mockResolvedValueOnce({ data: { success: true, contract: row }, error: null });
        await expect(getContract(id.toUpperCase())).resolves.toMatchObject({ id, title: 'Draft' });
        expect(mocks.rpc).toHaveBeenCalledWith('crm_read_contracts', { p_org: org, p_actor: actor, p_id: id });
    });
});
