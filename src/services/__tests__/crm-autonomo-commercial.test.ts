import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import { AccountService } from '../AccountService';
import { ContactService } from '../ContactService';
import { ProposalService } from '../ProposalService';
import { DealService } from '../DealService';
import { LeadService } from '../LeadService';
import { SalesService } from '../SalesService';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

// Resolve the Next.js aliases in Vitest using the real implementations.
vi.mock('@/utils/productSorting', () => import('../../utils/productSorting'));
vi.mock('@/lib/string-utils', () => import('../../lib/string-utils'));
vi.mock('@/lib/commercial-rpc-errors', () => import('../../lib/commercial-rpc-errors'));

const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe.each([
    {
        name: 'oportunidade',
        update: () => DealService.updateDeal(ACTOR, ID, ORG, { probability: 50 }),
    },
    {
        name: 'pedido',
        update: () => SalesService.updateSalesOrder(ORG, ID, { payment_status: 'paid' }, ACTOR),
    },
    {
        name: 'parcela',
        update: () => SalesService.updateInstallmentStatus(ORG, ID, 'paid', ACTOR),
    },
])('recibo de atualização de $name', ({ update }) => {
    const receipt = { id: ID, organization_id: ORG };

    function reply(data: unknown, error: unknown = null) {
        const rpc = vi.fn().mockResolvedValue({ data, error });
        vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);
        return rpc;
    }

    it('retorna a linha da entidade solicitada após uma única chamada', async () => {
        const rpc = reply(receipt);
        await expect(update()).resolves.toEqual(receipt);
        expect(rpc).toHaveBeenCalledTimes(1);
    });

    it.each([
        { id: OTHER, organization_id: ORG },
        { id: ID, organization_id: OTHER },
        { id: ID },
        null,
    ])('rejeita recibo ausente ou incompatível (%#)', async (data) => {
        reply(data);
        await expect(update()).rejects.toThrow();
    });

    it('rejeita erro do RPC mesmo com uma linha correspondente', async () => {
        reply(receipt, { message: 'synthetic RPC failure' });
        await expect(update()).rejects.toThrow();
    });
});

const failure = { message: 'synthetic query failure' };
const activeProfile = { role: 'vendedor', status: 'active' };

function database(...replies: { data: unknown; error?: unknown }[]) {
    const queries = replies.map(({ data, error = null }) => {
        const result = { data, error };
        const query = {
            select: vi.fn().mockReturnThis(),
            overrideTypes: vi.fn().mockReturnThis(),
            gt: vi.fn().mockReturnThis(),
            // PostgREST's range returns a thenable builder, not an already resolved response.
            range: vi.fn().mockReturnValue(Object.assign(Promise.resolve({ data: [], error: null }), {
                overrideTypes: () => Promise.resolve({ data: [], error: null }),
            })).mockReturnValueOnce(Object.assign(Promise.resolve(result), {
                overrideTypes: () => Promise.resolve(result),
            })),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            insert: vi.fn().mockReturnThis(),
            update: vi.fn().mockReturnThis(),
            delete: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue(result),
            maybeSingle: vi.fn().mockResolvedValue(result),
            then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
        };
        return query;
    });
    let nextQuery = 0;
    const from = vi.fn((table: string) => {
        const query = queries[nextQuery++];
        if (!query) throw new Error(`Unexpected query: ${table}`);
        return query;
    });
    vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>);
    return { from, queries };
}

describe('leituras do pipeline', () => {
    it.each([
        { data: null },
        { data: { ...activeProfile, status: 'inactive' } },
        { data: activeProfile, error: failure },
    ])('bloqueia as leituras após perfil indisponível (%#)', async (reply) => {
        const { from, queries } = database(reply);
        await expect(DealService.getPipelineData(ACTOR, ORG)).rejects.toThrow('Perfil indisponível.');
        expect(from.mock.calls).toEqual([['profiles']]);
        expect(queries[0].eq).toHaveBeenCalledWith('id', ACTOR);
        expect(queries[0].eq).toHaveBeenCalledWith('organization_id', ORG);
    });

    it.each(['vendedor', 'admin', 'manager'])('preserva vazio legítimo e escopo para %s', async (role) => {
        const { queries } = database({ data: { ...activeProfile, role } }, ...Array.from({ length: 4 }, () => ({ data: [] })));
        await expect(DealService.getPipelineData(ACTOR, ORG)).resolves.toEqual({
            deals: [], profile: null, distributors: [], allAccounts: [],
        });
        for (const query of queries) expect(query.eq).toHaveBeenCalledWith('organization_id', ORG);
        expect(queries[1].eq.mock.calls.filter(([column]) => column === 'owner_id'))
            .toEqual(role === 'vendedor' ? [['owner_id', ACTOR]] : []);
        expect(queries[1].eq).toHaveBeenCalledWith('deal_products.organization_id', ORG);
        expect(queries[1].eq).toHaveBeenCalledWith('account_data.organization_id', ORG);
        expect(queries[3].eq).toHaveBeenCalledWith('relationship_type', 'Distribuidor');
    });

    it.each([
        [0, 'oportunidades'], [1, 'perfis'], [2, 'distribuidores'], [3, 'contas'],
    ] as const)('rejeita falha na leitura %i (%s)', async (index, resource) => {
        for (const failed of [{ data: [], error: failure }, { data: null }]) {
            const lists = Array.from({ length: 4 }, (_, i) => i === index ? failed : { data: [] });
            database({ data: activeProfile }, ...lists);
            await expect(DealService.getPipelineData(ACTOR, ORG)).rejects.toThrow(resource);
        }
    });
});

describe('detalhes da oportunidade', () => {
    const deal = { id: ID, organization_id: ORG, owner_id: ACTOR, account_id: OTHER };
    const details = () => DealService.getDealDetails(ACTOR, ID, ORG);
    const replies = [
        { data: deal }, { data: [] }, { data: [] }, { data: { id: OTHER } }, { data: [] }, { data: null },
    ];

    it('retorna null apenas para oportunidade ausente dentro do escopo', async () => {
        const { from, queries } = database({ data: activeProfile }, { data: null });
        await expect(details()).resolves.toBeNull();
        expect(from.mock.calls).toEqual([['profiles'], ['deals']]);
        expect(queries[1].eq.mock.calls).toEqual([['id', ID], ['organization_id', ORG], ['owner_id', ACTOR]]);
        expect(queries[1].maybeSingle).toHaveBeenCalledOnce();
    });

    it('preserva coleções vazias e procura o responsável apenas no tenant da oportunidade', async () => {
        const { from, queries } = database({ data: activeProfile }, ...replies);
        await expect(details()).resolves.toMatchObject({
            id: ID, owner_profile: null, deal_products: [], deal_activities: [], account: { id: OTHER, contacts: [] },
        });
        expect(from.mock.calls).toEqual([
            ['profiles'], ['deals'], ['deal_products'], ['activities'], ['accounts'], ['account_contacts'], ['profiles'],
        ]);
        for (const query of queries) expect(query.eq).toHaveBeenCalledWith('organization_id', ORG);
        expect(queries[6].eq).toHaveBeenCalledWith('id', ACTOR);
        expect(queries[6].maybeSingle).toHaveBeenCalledOnce();
    });

    it.each([
        [0, 'a oportunidade'], [1, 'produtos'], [2, 'atividades'],
        [3, 'conta da oportunidade'], [4, 'contatos'], [5, 'responsável'],
    ] as const)('propaga erro da leitura %i (%s)', async (index, resource) => {
        database({ data: activeProfile }, ...replies.map((reply, i) => i === index ? { ...reply, error: failure } : reply));
        await expect(details()).rejects.toThrow(resource);
    });
});

describe.each([
    { method: 'update' as const, write: () => LeadService.updateLead(ACTOR, ID, ORG, { id: OTHER, organization_id: OTHER, status: 'Qualificado' }) },
    { method: 'delete' as const, write: () => LeadService.deleteLead(ACTOR, ID, ORG) },
])('recibo de lead ($method)', ({ method, write }) => {
    it('confirma uma única gravação com identidade e tenant correspondentes', async () => {
        const { from, queries: [query] } = database({ data: { id: ID, organization_id: ORG } });
        await expect(write()).resolves.toBe(true);
        expect(from.mock.calls).toEqual([['leads']]);
        expect(query[method]).toHaveBeenCalledOnce();
        if (method === 'update') expect(query.update).toHaveBeenCalledWith({ status: 'Qualificado' });
        expect(query.eq.mock.calls).toEqual([['id', ID], ['organization_id', ORG]]);
        expect(query.select).toHaveBeenCalledWith('id, organization_id');
        expect(query.maybeSingle).toHaveBeenCalledOnce();
    });

    it.each([
        { data: null },
        { data: { id: OTHER, organization_id: ORG } },
        { data: { id: ID, organization_id: OTHER } },
        { data: { id: ID, organization_id: ORG }, error: failure },
    ])('rejeita gravação sem confirmação e não repete a mutação (%#)', async (reply) => {
        const { from, queries: [query] } = database(reply);
        await expect(write()).rejects.toThrow();
        expect(from).toHaveBeenCalledOnce();
        expect(query[method]).toHaveBeenCalledOnce();
    });
});

describe('criação de lead', () => {
    it('valida o tenant do recibo e devolve a linha criada', async () => {
        const row = { id: ID, organization_id: ORG, company: 'Empresa' };
        const { from, queries: [query] } = database({ data: row });
        await expect(LeadService.createLead(ACTOR, ORG, { organization_id: OTHER })).resolves.toEqual(row);
        expect(from.mock.calls).toEqual([['leads']]);
        expect(query.insert).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ organization_id: ORG })]);
    });

    it.each([
        { data: null },
        { data: { id: '', organization_id: ORG } },
        { data: { id: OTHER, organization_id: ORG } },
        { data: { id: ID, organization_id: OTHER } },
        { data: { id: ID, organization_id: ORG }, error: failure },
    ])('rejeita recibo inválido de inserção (%#)', async (reply) => {
        const { from, queries: [query] } = database(reply);
        await expect(LeadService.createLead(ACTOR, ORG, { id: ID })).rejects.toThrow();
        expect(from).toHaveBeenCalledOnce();
        expect(query.insert).toHaveBeenCalledOnce();
    });
});

describe('leitura comercial de propostas', () => {
    it('aplica a visibilidade do vendedor à oportunidade vinculada antes de devolver propostas', async () => {
        const row = { id: OTHER, deal_id: ID };
        const { queries } = database({ data: activeProfile }, { data: [] });
        queries[1].range.mockReset().mockImplementation(async (from: number) => {
            const ownerFilter = queries[1].eq.mock.calls.find(([column]) => column === 'visible_deal.owner_id');
            return { data: from === 0 && (!ownerFilter || ownerFilter[1] === OTHER) ? [row] : [], error: null };
        });
        await expect(ProposalService.fetchProposals(ACTOR, ID, ORG)).resolves.toEqual([]);
        expect(queries[0].eq).toHaveBeenCalledWith('id', ACTOR);
        expect(queries[0].eq).toHaveBeenCalledWith('organization_id', ORG);
        expect(queries[1].select).toHaveBeenCalledWith('*, visible_deal:deals!proposals_deal_id_fkey!inner()');
        expect(queries[1].eq).toHaveBeenCalledWith('deal_id', ID);
        expect(queries[1].eq).toHaveBeenCalledWith('organization_id', ORG);
        expect(queries[1].eq).toHaveBeenCalledWith('visible_deal.organization_id', ORG);
        expect(queries[1].eq).toHaveBeenCalledWith('visible_deal.owner_id', ACTOR);
    });

    it.each(['admin', 'manager'])('permite a leitura organizacional de %s e preserva o payload', async role => {
        const row = { id: OTHER, deal_id: ID, created_at: 'date', content_json: { sections: [] } };
        const { queries } = database({ data: { role, status: 'active' } }, { data: [row] });
        await expect(ProposalService.fetchProposals(ACTOR, ID, ORG)).resolves.toEqual([
            { ...row, dealId: ID, createdAt: 'date', content: row.content_json },
        ]);
        expect(queries[1].eq).not.toHaveBeenCalledWith('visible_deal.owner_id', ACTOR);
    });

    it('propaga falha de página posterior sem retornar uma lista parcial', async () => {
        const { queries } = database({ data: activeProfile }, { data: [{ id: OTHER }] });
        queries[1].range.mockResolvedValue({ data: null, error: failure });
        await expect(ProposalService.fetchProposals(ACTOR, ID, ORG)).rejects.toThrow('Não foi possível carregar as propostas.');
        expect(queries[1].range.mock.calls).toEqual([[0, 499], [1, 500]]);
    });
});

describe('leituras comerciais de empresas e contatos', () => {
    it.each([
        () => AccountService.getAccounts(ACTOR, ORG),
        () => AccountService.getSimpleAccounts(ACTOR, ORG),
        () => AccountService.getManufacturers(ACTOR, ORG),
        () => ContactService.getAccountContacts(ACTOR, ORG),
    ])('distingue ausência legítima de falha de consulta (%#)', async read => {
        database({ data: [] });
        await expect(read()).resolves.toEqual([]);
        database({ data: null, error: failure });
        await expect(read()).rejects.toThrow('Não foi possível carregar');
    });

    it('retorna todas as opções de fabricantes mesmo quando o servidor limita cada página', async () => {
        const first = { id: ID, name: 'Fabricante A' };
        const second = { id: OTHER, name: 'Fabricante B' };
        const { queries: [query] } = database({ data: [first] });
        query.range.mockResolvedValueOnce({ data: [second], error: null });

        await expect(AccountService.getManufacturers(ACTOR, ORG)).resolves.toEqual([first, second]);
        expect(query.eq).toHaveBeenCalledWith('organization_id', ORG);
        expect(query.eq).toHaveBeenCalledWith('relationship_type', 'Fabricante');
        expect(query.range.mock.calls).toEqual([[0, 499], [1, 500], [2, 501]]);
    });

    it('reúne as páginas de contatos e filiais sob a empresa correta', async () => {
        const contact = { id: OTHER, name: 'Contato', account_id: ID };
        const orphan = { id: ACTOR, name: 'Outro vínculo', account_id: OTHER };
        const branch = { id: OTHER, name: 'Filial', account_id: ID };
        const { queries } = database(
            { data: [{ id: ID, name: 'Empresa', aggregate_revision: OTHER }] },
            { data: [orphan] }, { data: [branch] },
            { data: [contact] }, { data: [] }, { data: [] },
        );
        await expect(AccountService.getAccounts(ACTOR, ORG)).resolves.toEqual([{
            id: ID, name: 'Empresa', aggregate_revision: OTHER, tags: [],
            contacts: [{ id: OTHER, name: 'Contato' }], branches: [branch],
        }]);
        expect(queries[1].eq).toHaveBeenCalledWith('organization_id', ORG);
        expect(queries[2].eq).toHaveBeenCalledWith('organization_id', ORG);
        expect(queries[3].gt).toHaveBeenCalledWith('id', ACTOR);
    });

    it('mantém o filtro da empresa antes da paginação tipada', async () => {
        const row = { id: OTHER, account_id: ID, account: { id: ID, name: 'Empresa' } };
        const { queries: [query] } = database({ data: [row] });
        await expect(ContactService.getAccountContacts(ACTOR, ORG, ID)).resolves.toEqual([row]);
        expect(query.eq).toHaveBeenCalledWith('account_id', ID);
        expect(query.range.mock.calls).toEqual([[0, 499], [1, 500]]);
    });

    it('preserva contatos independentes e exclui vínculos sem empresa no tenant', async () => {
        const standalone = { id: ACTOR, account_id: null, account: null };
        const linked = { id: OTHER, account_id: ID, account: { id: ID, name: 'Empresa' } };
        const invalid = { id: ID, account_id: OTHER, account: null };
        for (const read of [
            async () => (await ContactService.getContacts(ACTOR, ORG)).contacts,
            () => ContactService.getAccountContacts(ACTOR, ORG),
        ]) {
            const { queries } = database({ data: [standalone, invalid, linked] });
            await expect(read()).resolves.toEqual([standalone, linked]);
            expect(queries[0].eq).toHaveBeenCalledWith('account.organization_id', ORG);
        }
    });
});
