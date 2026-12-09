import { expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import { ContactService } from '../ContactService';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/string-utils', () => import('../../lib/string-utils'));
vi.mock('@/lib/commercial-rpc-errors', () => import('../../lib/commercial-rpc-errors'));

const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

it('oculta detalhes de rejeições inesperadas do RPC ao criar contato', async () => {
    for (const rejection of [new Error('synthetic private text'), null, 'synthetic private text']) {
        const rpc = vi.fn().mockRejectedValue(rejection);
        vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);

        await expect(ContactService.createContact(ACTOR, ORG, {})).resolves.toEqual({
            success: false, error: 'Não foi possível salvar o contato.',
        });
        expect(rpc).toHaveBeenCalledOnce();
    }
});

it('preserva a mensagem traduzida para erro estruturado conhecido', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'CRM_CONTACT_DUPLICATE' } });
    vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);

    await expect(ContactService.createContact(ACTOR, ORG, {})).resolves.toEqual({
        success: false, error: 'Já existe um contato com esses dados.',
    });
    expect(rpc).toHaveBeenCalledOnce();
});

it('preserva a falha de confirmação para um recibo inválido', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);

    await expect(ContactService.createContact(ACTOR, ORG, {})).resolves.toEqual({
        success: false, error: 'Gravação do contato não confirmada.',
    });
    expect(rpc).toHaveBeenCalledOnce();
});

it('retorna o contato de uma mutação confirmada', async () => {
    const contact = { id: ID, organization_id: ORG, name: 'Contato' };
    const rpc = vi.fn().mockResolvedValue({ data: { success: true, id: ID, contact }, error: null });
    vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);

    await expect(ContactService.createContact(ACTOR, ORG, {})).resolves.toEqual({ success: true, data: contact });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('crm_mutate_contact_atomic', {
        p_org: ORG, p_actor: ACTOR, p_mode: 'create', p_id: null, p_fields: {},
    });
});
