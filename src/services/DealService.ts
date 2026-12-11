import { createAdminClient } from '@/lib/supabase/admin';
import { sortProductsHierarchically } from '@/utils/productSorting';
import { normalizeCasing } from '@/lib/string-utils';
import { Deal, DealProduct } from '@/types/deal';
import { Profile } from '@/types/profile';
import { Account } from '@/types/account';
import { Activity } from '@/types/activity';
import { normalizeDealProductCurrencyFields } from './dealProductCurrencyPayload';
import { commercialRpcError } from '@/lib/commercial-rpc-errors';

function readProductNumber(value: unknown, fallback: number): number {
    if (value == null) return fallback;
    const number = typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())
        ? Number(value)
        : value;
    if (typeof number !== 'number' || !Number.isFinite(number)) {
        throw new Error('Revise os valores numéricos dos produtos.');
    }
    return number;
}

export interface PipelineData {
    deals: Deal[];
    profile: Profile | null;
    distributors: Account[];
    allAccounts: Account[];
}

/**
 * DealService handles all business logic and database interactions for Deals and Pipeline.
 * Uses service role client + explicit organization_id filter for tenant isolation.
 */
export class DealService {

    static async getPipelineData(userId: string, organizationId: string): Promise<PipelineData> {
        const supabase = createAdminClient();

        // 1. Fetch current user profile to check role
        const { data: currentUserProfile, error: profileError } = await supabase
            .from('profiles')
            .select('role,status')
            .eq('id', userId).eq('organization_id', organizationId).eq('status','active')
            .single();

        if (profileError || currentUserProfile?.status !== 'active') throw new Error('Perfil indisponível.');
        const isAdminOrManager = ['admin','manager'].includes(currentUserProfile.role);

        // 2. Fetch Deals with conditional filtering
        let query = supabase
            .from('deals')
            .select(`
                *,
                deal_products(*),
                account_data:accounts!deals_account_id_fkey(id, name)
            `)
            .eq('organization_id', organizationId)
            .eq('deal_products.organization_id', organizationId)
            .eq('account_data.organization_id', organizationId);

        // Apply ownership filter for sales/vendors
        if (!isAdminOrManager) {
            query = query.eq('owner_id', userId);
        }

        const { data: deals, error } = await query.order('created_at', { ascending: false });

        if (error || !Array.isArray(deals)) throw new Error('Não foi possível carregar as oportunidades.');

        // 3. Fetch Profiles for mapping
        const { data: allProfiles, error: profilesError } = await supabase
            .from('profiles')
            .select('id, full_name, avatar_url, commission_rules').eq('organization_id', organizationId);

        if (profilesError || !Array.isArray(allProfiles)) throw new Error('Não foi possível carregar os perfis.');

        const profilesMap = allProfiles.reduce((acc: Record<string, Profile>, p) => {
            acc[p.id] = p as Profile;
            return acc;
        }, {} as Record<string, Profile>);

        const profile = profilesMap[userId] || null;

        // 3. Map Data
        const finalDeals: Deal[] = deals.map((d) => {
            const ownerProfile = profilesMap[d.owner_id] || null;
            return {
                ...d,
                owner_profile: ownerProfile,
                owner: ownerProfile?.full_name || d.owner || 'Desconhecido',
                company: (d as any).account_data?.name || d.company || 'Cliente',
                deal_products: sortProductsHierarchically(d.deal_products || [])
            } as Deal;
        });

        // 4. Fetch Distributors
        const { data: distributors, error: distError } = await supabase
            .from('accounts')
            .select('id, name, cnpj, payment_terms, logo_url, account_branches(id, name, cnpj), account_contacts(id, name, email, mobile_phone, landline_phone, role)')
            .eq('organization_id', organizationId)
            .eq('relationship_type', 'Distribuidor')
            .order('name');

        if (distError || !Array.isArray(distributors)) throw new Error('Não foi possível carregar os distribuidores.');

        // 5. Fetch all accounts (for Manufacturer mapping)
        const { data: allAccounts, error: accountsError } = await supabase
            .from('accounts')
            .select('id, name, logo_url, relationship_type, account_contacts(id, name, email, mobile_phone, landline_phone, role)')
            .eq('organization_id', organizationId)
            .order('name');

        if (accountsError || !Array.isArray(allAccounts)) throw new Error('Não foi possível carregar as contas.');

        return {
            deals: finalDeals,
            profile: profile as Profile | null,
            distributors: distributors as unknown as Account[],
            allAccounts: allAccounts as unknown as Account[]
        };
    }

    static async getDealDetails(userId: string, dealId: string, organizationId: string): Promise<Deal | null> {
        const supabase = createAdminClient();

        // 1. Get user role
        const { data: profile_role, error: profileError } = await supabase.from('profiles')
            .select('role,status').eq('id',userId).eq('organization_id',organizationId).single();
        if (profileError || profile_role?.status !== 'active') throw new Error('Perfil indisponível.');
        const isAdminOrManager = ['admin','manager'].includes(profile_role.role);

        // 2. Fetch deal with role-based restriction
        let query = supabase
            .from('deals')
            .select('*')
            .eq('id', dealId)
            .eq('organization_id', organizationId);
        
        if (!isAdminOrManager) {
            query = query.eq('owner_id', userId);
        }

        const { data: deal, error } = await query.maybeSingle();
        if (error) throw new Error('Não foi possível carregar a oportunidade.');
        if (!deal) return null;

        const { data: products, error: productsError } = await supabase
            .from('deal_products')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .order('display_order', { ascending: true });

        if (productsError || !Array.isArray(products)) throw new Error('Não foi possível carregar os produtos da oportunidade.');

        const { data: activities, error: activitiesError } = await supabase
            .from('activities')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        if (activitiesError || !Array.isArray(activities)) throw new Error('Não foi possível carregar as atividades da oportunidade.');

        let account: Account | null = null;
        if (deal.account_id) {
            const { data: acc, error: accountError } = await supabase
                .from('accounts')
                .select('*')
                .eq('id', deal.account_id)
                .eq('organization_id', organizationId)
                .maybeSingle();
            if (accountError) throw new Error('Não foi possível carregar a conta da oportunidade.');
            if (acc) {
                const { data: contacts, error: contactsError } = await supabase
                    .from('account_contacts')
                    .select('*')
                    .eq('account_id', acc.id)
                    .eq('organization_id', organizationId);
                if (contactsError || !Array.isArray(contacts)) throw new Error('Não foi possível carregar os contatos da conta.');
                account = { ...(acc as Account), contacts };
            }
        }

        let owner_profile: Profile | null = null;
        if (deal.owner_id) {
            const { data: profile, error: ownerError } = await supabase
                .from('profiles')
                .select('id, full_name, avatar_url, commission_rules')
                .eq('id', deal.owner_id)
                .eq('organization_id', organizationId)
                .maybeSingle();
            if (ownerError) throw new Error('Não foi possível carregar o responsável pela oportunidade.');
            if (profile) {
                owner_profile = profile as Profile;
            }
        }

        return {
            ...deal,
            owner_profile,
            deal_products: sortProductsHierarchically(products as DealProduct[]),
            deal_activities: activities as Activity[],
            account: account
        } as Deal;
    }

    static async createDeal(userId: string, organizationId: string, dealData: Partial<Deal>): Promise<Deal> {
        const supabase = createAdminClient();

        if (dealData.stage === 'won' || dealData.stage === 'lost') throw new Error('Use o fluxo de fechamento da oportunidade.');
        const { data: actor, error: actorError } = await supabase.from('profiles').select('full_name,role,status')
            .eq('id',userId).eq('organization_id',organizationId).single();
        if (actorError || actor?.status !== 'active' || !['admin','manager','vendedor'].includes(actor.role)) throw new Error('Operação não autorizada.');
        let company = dealData.company?.trim();
        if (dealData.account_id) {
            const { data: account, error: accountError } = await supabase.from('accounts').select('id,name')
                .eq('id',dealData.account_id).eq('organization_id',organizationId).maybeSingle();
            if (accountError || !account) throw new Error('Cliente não encontrado ou acesso negado.');
            company = account.name;
        }
        if (!company) throw new Error('Informe a empresa da oportunidade.');
        if (!dealData.title?.trim() || (dealData.value != null && (!Number.isFinite(dealData.value) || dealData.value < 0)) ||
            (dealData.probability != null && (!Number.isInteger(dealData.probability) || dealData.probability < 0 || dealData.probability > 100)))
            throw new Error('Dados inválidos da oportunidade.');
        const payload = {
            title: normalizeCasing(dealData.title || '', 'title'),
            account_id: dealData.account_id || null,
            owner_id: userId,
            owner: actor.full_name || 'Vendedor',
            company: normalizeCasing(company, 'name'),
            value: dealData.value || 0,
            stage: dealData.stage || 'qualification',
            probability: dealData.probability ?? 20,
            expected_close_date: dealData.expected_close_date || null,
            description: dealData.description || null,
            organization_id: organizationId
        };

        const { data, error } = await supabase.from('deals').insert([payload]).select().single();
        if (error) throw new Error('Não foi possível salvar a oportunidade.');
        if (typeof data?.id !== 'string' || !data.id.trim() ||
            data.organization_id !== organizationId.toLowerCase()) {
            throw new Error('Não foi possível confirmar a criação da oportunidade.');
        }
        return data as Deal;
    }

    static async updateDeal(userId: string, dealId: string, organizationId: string, updates: Partial<Deal>): Promise<Deal> {
        if (!updates || typeof updates !== 'object' || Array.isArray(updates)) throw new Error('Alteração inválida.');
        const allowedColumns = new Set([
            'title','account_id','owner_id','owner','company','value','stage','probability','expected_close_date',
            'description','loss_reason','health_score','health_trend','risk_factors','tags','billing_type',
            'distributor_id','distributor_contact_id','manufacturer_contact_id','supplier_id','client_contact_id',
            'lead_source','next_step','commission_deduction','custom_fields','client_contact_role','client_contact_notes',
            'distributor_contact_role','distributor_contact_notes','manufacturer_contact_role','manufacturer_contact_notes',
            'client_contact_last_interaction','distributor_contact_last_interaction','manufacturer_contact_last_interaction',
        ]);
        const payload = Object.fromEntries(Object.entries(updates).filter(([key, value]) => allowedColumns.has(key) && value !== undefined)
            .map(([key, value]) => [key, key === 'title' && typeof value === 'string' ? normalizeCasing(value, 'title')
                : key === 'company' && typeof value === 'string' ? normalizeCasing(value, 'name') : value === '' ? null : value]));
        if (!Object.keys(payload).length) throw new Error('Nenhum campo válido para alterar.');
        const { data, error } = await createAdminClient().rpc('crm_update_deal_atomic', {
            p_org: organizationId, p_actor: userId, p_deal: dealId, p_updates: payload,
        });
        if (error || data?.id !== dealId.toLowerCase() || data.organization_id !== organizationId.toLowerCase()) {
            throw new Error(commercialRpcError(error, 'Não foi possível atualizar a oportunidade.'));
        }
        return data as Deal;
    }

    static async updateDealStage(userId: string, dealId: string, organizationId: string, newStage: string, probability?: number) {
        return this.updateDeal(userId, dealId, organizationId, { stage: newStage, ...(probability === undefined ? {} : { probability }) });
    }

    static async deleteDeal(userId: string, dealId: string, organizationId: string) {
        const { data, error } = await createAdminClient().rpc('crm_delete_empty_record', {
            p_org: organizationId, p_actor: userId, p_kind: 'deal', p_id: dealId,
        });
        if (error || data?.success !== true || data.id !== dealId) throw new Error(commercialRpcError(error, 'Exclusão não confirmada.'));
        return true;
    }

    static async duplicateDeal(userId: string, dealId: string, organizationId: string): Promise<Deal> {
        const { data, error } = await createAdminClient().rpc('crm_duplicate_deal_atomic', {
            p_org: organizationId, p_actor: userId, p_deal: dealId,
        });
        if (error) throw new Error(commercialRpcError(error, 'Não foi possível duplicar a oportunidade.'));
        if (data?.success !== true || typeof data.deal?.id !== 'string' || !data.deal.id.trim() ||
            data.deal.id.toLowerCase() === dealId.toLowerCase() ||
            data.deal.organization_id !== organizationId.toLowerCase() ||
            !Number.isSafeInteger(data.products) || data.products < 0) {
            throw new Error('Não foi possível confirmar a duplicação da oportunidade.');
        }
        return data.deal as Deal;
    }

    private static async mutateProducts(userId: string, organizationId: string, dealId: string | null,
        mode: 'add' | 'update' | 'delete' | 'reorder', payload: Record<string, unknown>[]) {
        const { data, error } = await createAdminClient().rpc('crm_mutate_deal_products', {
            p_org: organizationId, p_actor: userId, p_deal: dealId, p_mode: mode, p_payload: payload,
        });
        if (error || data?.success !== true || data.processed !== payload.length || !Array.isArray(data.items) ||
            (mode !== 'delete' && data.items.length !== payload.length)) {
            throw new Error(commercialRpcError(error, 'Alteração dos produtos não confirmada. Recarregue a oportunidade.'));
        }
        return data.items as DealProduct[];
    }

    static async addDealProduct(userId: string, dealId: string, organizationId: string, productData: Partial<DealProduct>): Promise<DealProduct> {
        const payload = {
            product_id: productData.product_id || productData.id || null,
            name: productData.name,
            unit_price: readProductNumber(productData.unit_price, 0),
            quantity: readProductNumber(productData.quantity, 1),
            cost: readProductNumber(productData.cost, 0),
            sku: productData.sku || '',
            description: productData.description || '',
            margin: readProductNumber(productData.margin, 0),
            manufacturer: productData.manufacturer || '',
            category: productData.category || '',
            subcategory: productData.subcategory || '',
            duration: productData.duration,
            duration_unit: productData.duration_unit,
            show_sku_on_proposal: productData.show_sku_on_proposal,
            display_order: productData.display_order,
            is_bid: productData.is_bid || false,
            ...normalizeDealProductCurrencyFields(productData),
            billing_type: productData.billing_type || 'indirect',
            distributor_id: productData.distributor_id || null,
            distributor_cnpj: productData.distributor_cnpj || null,
            pricing_model: productData.pricing_model || 'one_time'
        };

        const [data] = await this.mutateProducts(userId, organizationId, dealId, 'add', [payload]);
        return data;
    }

    static async updateDealProduct(userId: string, itemId: string, organizationId: string, updates: Partial<DealProduct>): Promise<DealProduct> {
        if (!updates || typeof updates !== 'object' || Array.isArray(updates) || Object.hasOwn(updates, 'id')) {
            throw new Error('Campos de produto inválidos.');
        }
        const [data] = await this.mutateProducts(userId, organizationId, null, 'update', [{ ...updates, id: itemId }]);
        return data;
    }

    static async removeDealProduct(userId: string, itemId: string, organizationId: string) {
        await this.mutateProducts(userId, organizationId, null, 'delete', [{ id: itemId }]);
        return true;
    }

    static async bulkRemoveDealProducts(userId: string, itemIds: string[], organizationId: string) {
        await this.mutateProducts(userId, organizationId, null, 'delete', itemIds.map(id => ({ id })));
        return true;
    }

    static async reorderDealProducts(userId: string, organizationId: string, items: { id: string, display_order: number }[]) {
        await this.mutateProducts(userId, organizationId, null, 'reorder', items);
        return true;
    }

    static async bulkAddDealProducts(userId: string, dealId: string, organizationId: string, products: any[]): Promise<DealProduct[]> {
        const supabase = createAdminClient();

        const isValidUUID = (id: any) =>
            typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

        const potentialProductIds = products.map(p => p.product_id || p.external_id).filter(id => isValidUUID(id));
        const validProductIds = new Set<string>();

        if (potentialProductIds.length > 0) {
            const { data: existingProducts, error: verifyError } = await supabase
                .from('products')
                .select('id')
                .in('id', potentialProductIds)
                .eq('organization_id', organizationId);
            if (verifyError) throw new Error('Não foi possível verificar os produtos do catálogo.');
            if (existingProducts) existingProducts.forEach(p => validProductIds.add(p.id));
        }

        const payload = products.map(p => {
            const candidateId = p.product_id || p.external_id || p.id;
            const finalProductId = (isValidUUID(candidateId) && validProductIds.has(candidateId)) ? candidateId : null;
            const finalExternalId = p.external_id || (candidateId !== finalProductId && isValidUUID(candidateId) ? candidateId : null);
            return {
                product_id: finalProductId,
                external_id: finalExternalId,
                name: p.name || 'Produto Sem Nome',
                unit_price: readProductNumber(p.unit_price ?? p.price, 0),
                quantity: readProductNumber(p.quantity, 1),
                cost: readProductNumber(p.cost, 0),
                sku: p.sku || '',
                description: typeof p.description === 'string' ? p.description : JSON.stringify(p.description || ''),
                margin: readProductNumber(p.margin, 0),
                manufacturer: p.manufacturer || '',
                category: p.category || '',
                subcategory: p.subcategory || '',
                duration: p.duration,
                duration_unit: p.duration_unit,
                show_sku_on_proposal: p.show_sku_on_proposal,
                distributor_id: isValidUUID(p.distributor_id) ? p.distributor_id : null,
                ...normalizeDealProductCurrencyFields(p),
                is_bid: !!p.is_bid,
                bid_number: p.bid_number || null,
                bid_validity: p.bid_validity || null,
                display_order: p.display_order ?? 999,
                billing_type: p.billing_type || 'indirect',
                distributor_cnpj: p.distributor_cnpj || null,
                pricing_model: p.pricing_model || 'one_time'
            };
        });

        return await this.mutateProducts(userId, organizationId, dealId, 'add', payload);
    }

    static async getOrCreateRoom(userId: string, dealId: string, organizationId: string): Promise<{ room?: any, error?: string }> {
        const supabase = createAdminClient();

        // 1. Double check the deal belongs to the organization first (security)
        const { data: deal, error: dealError } = await supabase
            .from('deals')
            .select('id')
            .eq('id', dealId)
            .eq('organization_id', organizationId)
            .single();

        if (dealError || !deal) {
            console.error('[DealService] deal room deal fetch failed');
            return { error: 'Acesso negado ou oportunidade não encontrada' };
        }

        const { data: existing, error: fetchError } = await supabase
            .from('deal_rooms')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .maybeSingle();

        if (fetchError) {
            console.error('[DealService] deal room fetch failed');
            return { error: 'Não foi possível acessar a sala da oportunidade.' };
        }

        if (existing) return { room: existing };

        // 3. Try to insert with organization_id
        const { data: newRoom, error: insertError } = await supabase
            .from('deal_rooms')
            .insert([{ deal_id: dealId, organization_id: organizationId }])
            .select()
            .single();

        if (insertError) {
            console.error('[DealService] deal room creation failed');
            return { error: 'Não foi possível criar a sala da oportunidade.' };
        }

        return { room: newRoom };
    }
}
