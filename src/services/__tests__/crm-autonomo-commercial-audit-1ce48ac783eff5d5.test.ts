import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DealService } from '../DealService';
import { fetchDealForEditor, fetchDistributorsForEditor } from '../../app/(dashboard)/pipeline/proposals/editor/actions';

const mocks = vi.hoisted(() => ({ createAdminClient: vi.fn(), requireSessionContext: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/auth-server', () => ({ requireSessionContext: mocks.requireSessionContext }));

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = '11111111-1111-4111-8111-111111111111';
const source = '22222222-2222-4222-8222-222222222222';
const created = '33333333-3333-4333-8333-333333333333';
const otherOrg = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireSessionContext.mockResolvedValue({ userId: actor, organizationId: org });
});

describe('confirmação de oportunidades comerciais', () => {
    function createDatabase(receipt: unknown, error: unknown = null) {
        const profile = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: { full_name: 'Vendedor', role: 'vendedor', status: 'active' }, error: null }) };
        const insert = { insert: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: receipt, error }) };
        const from = vi.fn((table: string) => table === 'profiles' ? profile : insert);
        mocks.createAdminClient.mockReturnValue({ from });
        return { from, insert };
    }

    it.each([null, {}, { id: '', organization_id: org }, { id: created, organization_id: otherOrg }])(
        'rejeita criação sem recibo da organização (%#)', async receipt => {
            createDatabase(receipt);
            await expect(DealService.createDeal(actor, org, { title: 'Negócio', company: 'Empresa', value: 100 }))
                .rejects.toThrow('confirmar a criação');
        },
    );

    it('confirma a criação com a linha persistida e mantém o payload comercial', async () => {
        const receipt = { id: created, organization_id: org, value: 100 };
        const { insert } = createDatabase(receipt);
        await expect(DealService.createDeal(actor, org, { title: 'Negócio', company: 'Empresa', value: 100 }))
            .resolves.toEqual(receipt);
        expect(insert.insert).toHaveBeenCalledWith([expect.objectContaining({ organization_id: org, owner_id: actor, value: 100 })]);
    });

    it.each([
        { success: true, deal: { id: created }, products: 1 },
        { success: true, deal: { id: source, organization_id: org }, products: 1 },
        { success: true, deal: { id: created, organization_id: otherOrg }, products: 1 },
        { success: true, deal: { id: created, organization_id: org } },
        { success: true, deal: { id: created, organization_id: org }, products: -1 },
        { success: true, deal: { id: created, organization_id: org }, products: 1.5 },
        { success: true, deal: { id: created, organization_id: org }, products: Number.MAX_SAFE_INTEGER + 1 },
    ])('rejeita duplicação com recibo inconsistente (%#)', async receipt => {
        const rpc = vi.fn().mockResolvedValue({ data: receipt, error: null });
        mocks.createAdminClient.mockReturnValue({ rpc });
        await expect(DealService.duplicateDeal(actor, source, org)).rejects.toThrow('confirmar a duplicação');
        expect(rpc).toHaveBeenCalledWith('crm_duplicate_deal_atomic', { p_org: org, p_actor: actor, p_deal: source });
    });

    it.each([0, 2])('aceita duplicação confirmada com %i produtos', async products => {
        const deal = { id: created, organization_id: org };
        const rpc = vi.fn().mockResolvedValue({ data: { success: true, deal, products }, error: null });
        mocks.createAdminClient.mockReturnValue({ rpc });
        await expect(DealService.duplicateDeal(actor, source, org)).resolves.toEqual(deal);
    });
});

describe('distribuidores do editor de propostas', () => {
    function database(data: unknown, error: unknown = null) {
        const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({ data, error }) };
        const from = vi.fn().mockReturnValue(query);
        mocks.createAdminClient.mockReturnValue({ from });
        return { from, query };
    }

    it.each([{ data: null, error: { message: 'falha' } }, { data: null, error: null }, { data: {}, error: null }])(
        'não apresenta falha de leitura como lista vazia (%#)', async ({ data, error }) => {
            const { query } = database(data, error);
            await expect(fetchDistributorsForEditor()).rejects.toThrow('Não foi possível carregar os distribuidores');
            expect(query.eq).toHaveBeenCalledWith('organization_id', org);
        },
    );

    it.each([{ rows: [] }, { rows: [{ id: created, name: 'Distribuidor', payment_terms: '30 dias' }] }])(
        'preserva lista válida, inclusive vazia (%#)', async ({ rows }) => {
            const { from, query } = database(rows);
            await expect(fetchDistributorsForEditor()).resolves.toEqual(rows);
            expect(from).toHaveBeenCalledWith('accounts');
            expect(query.eq).toHaveBeenCalledWith('organization_id', org);
            expect(query.eq).toHaveBeenCalledWith('relationship_type', 'Distribuidor');
            expect(query.eq).toHaveBeenCalledWith('account_branches.organization_id', org);
            expect(query.eq).toHaveBeenCalledWith('account_contacts.organization_id', org);
        },
    );
});

describe('escopo da oportunidade no editor de propostas', () => {
    const ownDeal = { id: created, organization_id: org, owner_id: actor,
        owner: 'Nome anterior', deal_products: [{ id: source, organization_id: org, deal_id: created }] };
    function database(role: string, deal: unknown, options: {
        status?: string; profileOrg?: string; dealError?: unknown; ownerError?: unknown; ownerOrg?: string;
    } = {}) {
        const scopeQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: { role, status: options.status ?? 'active',
                organization_id: options.profileOrg ?? org }, error: null }) };
        const dealQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: deal, error: options.dealError ?? null }) };
        const ownerId = (deal as {owner_id?:string} | null)?.owner_id ?? actor;
        const ownerQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: ownerId,
                organization_id: options.ownerOrg ?? org, full_name: 'Responsável confirmado' },
                error: options.ownerError ?? null }) };
        let profileReads = 0;
        const from = vi.fn((table: string) => {
            if (table === 'profiles') return profileReads++ === 0 ? scopeQuery : ownerQuery;
            if (table === 'deals') return dealQuery;
            throw new Error('Unexpected relation');
        });
        mocks.createAdminClient.mockReturnValue({ from });
        return { from, scopeQuery, dealQuery, ownerQuery };
    }
    it('aplica o mesmo filtro de proprietário do pipeline, inclusive com ID maiúsculo', async () => {
        const { scopeQuery, dealQuery, ownerQuery } = database('vendedor', { ...ownDeal });
        await expect(fetchDealForEditor(created.toUpperCase())).resolves.toMatchObject({
            id: created, owner: 'Responsável confirmado', deal_products: ownDeal.deal_products });
        expect(scopeQuery.eq).toHaveBeenCalledWith('id', actor);
        expect(scopeQuery.eq).toHaveBeenCalledWith('organization_id', org);
        expect(dealQuery.eq).toHaveBeenCalledWith('id', created);
        expect(dealQuery.eq).toHaveBeenCalledWith('organization_id', org);
        expect(dealQuery.eq).toHaveBeenCalledWith('owner_id', actor);
        expect(dealQuery.eq).toHaveBeenCalledWith('deal_products.organization_id', org);
        expect(ownerQuery.eq).toHaveBeenCalledWith('id', actor);
        expect(ownerQuery.eq).toHaveBeenCalledWith('organization_id', org);
    });
    it.each(['admin', 'manager'])('preserva leitura organizacional de %s', async role => {
        const { dealQuery, ownerQuery } = database(role, { ...ownDeal, owner_id: source });
        await expect(fetchDealForEditor(created)).resolves.toMatchObject({ id: created, owner_id: source });
        expect(dealQuery.eq).not.toHaveBeenCalledWith('owner_id', actor);
        expect(ownerQuery.eq).toHaveBeenCalledWith('id', source);
        expect(ownerQuery.eq).toHaveBeenCalledWith('organization_id', org);
    });
    it.each([
        { deal: null },
        { deal: { ...ownDeal, owner_id: source } },
        { deal: { ...ownDeal, organization_id: otherOrg } },
        { deal: { ...ownDeal, id: source } },
        { deal: { ...ownDeal, deal_products: null } },
        { deal: { ...ownDeal, deal_products: [{ id: source, organization_id: otherOrg, deal_id: created }] } },
        { deal: { ...ownDeal, deal_products: [{ id: source, organization_id: org, deal_id: source }] } },
    ])('nega projeção não autorizada ou inconsistente antes de ler o responsável (%#)', async ({ deal }) => {
        const { ownerQuery } = database('vendedor', deal);
        await expect(fetchDealForEditor(created)).rejects.toThrow();
        expect(ownerQuery.maybeSingle).not.toHaveBeenCalled();
    });
    it.each([
        { role: 'vendedor', options: { status: 'archived' } },
        { role: 'vendedor', options: { profileOrg: otherOrg } },
        { role: 'unknown', options: {} },
    ])('nega perfil não confirmado sem consultar oportunidade (%#)', async ({ role, options }) => {
        const { dealQuery } = database(role, { ...ownDeal }, options);
        await expect(fetchDealForEditor(created)).rejects.toThrow('Perfil comercial indisponível');
        expect(dealQuery.maybeSingle).not.toHaveBeenCalled();
    });
    it('distingue erro de leitura da ausência e não consulta responsável', async () => {
        const { ownerQuery } = database('vendedor', null, { dealError: { message: 'private detail' } });
        await expect(fetchDealForEditor(created)).rejects.toThrow('Não foi possível carregar a oportunidade.');
        expect(ownerQuery.maybeSingle).not.toHaveBeenCalled();
    });
    it.each([{ ownerError: { message: 'private detail' } }, { ownerOrg: otherOrg }])(
        'não retorna dados após falha ou vínculo incorreto do responsável (%#)', async options => {
            database('vendedor', { ...ownDeal }, options);
            await expect(fetchDealForEditor(created)).rejects.toThrow('Não foi possível carregar o responsável');
        });
    it('rejeita identificador inválido antes de qualquer consulta', async () => {
        await expect(fetchDealForEditor('not-a-uuid')).rejects.toThrow('Deal not found or access denied');
        expect(mocks.createAdminClient).not.toHaveBeenCalled();
    });
});
