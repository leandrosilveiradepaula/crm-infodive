import { createAdminClient } from '@/lib/supabase/admin';
import { sortProductsHierarchically } from '@/utils/productSorting';
import { normalizeCasing } from '@/lib/string-utils';
import { Deal, DealProduct } from '@/types/deal';
import { Profile } from '@/types/profile';
import { Account } from '@/types/account';
import { Activity } from '@/types/activity';
import { normalizeDealProductCurrencyFields } from './dealProductCurrencyPayload';
import { commercialRpcError } from '@/lib/commercial-rpc-errors';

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
        const { data: currentUserProfile } = await supabase
            .from('profiles')
            .select('role,status')
            .eq('id', userId).eq('organization_id', organizationId).eq('status','active')
            .single();

        const isAdminOrManager = ['admin','manager'].includes(currentUserProfile?.role);

        // 2. Fetch Deals with conditional filtering
        let query = supabase
            .from('deals')
            .select(`
                *,
                deal_products(*),
                account_data:accounts!deals_account_id_fkey(id, name)
            `)
            .eq('organization_id', organizationId);

        // Apply ownership filter for sales/vendors
        if (!isAdminOrManager) {
            query = query.eq('owner_id', userId);
        }

        const { data: deals, error } = await query.order('created_at', { ascending: false });

        if (error) {
            console.error('[DealService] pipeline data fetch failed');
            return { deals: [], profile: null, distributors: [], allAccounts: [] };
        }

        // 3. Fetch Profiles for mapping
        const { data: allProfiles } = await supabase
            .from('profiles')
            .select('id, full_name, avatar_url, commission_rules').eq('organization_id', organizationId);

        const profilesMap = (allProfiles || []).reduce((acc: Record<string, Profile>, p) => {
            acc[p.id] = p as Profile;
            return acc;
        }, {} as Record<string, Profile>);

        const profile = profilesMap[userId] || null;

        // 3. Map Data
        const finalDeals: Deal[] = (deals || []).map((d) => {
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

        if (distError) {
            console.error('[DealService] pipeline distributors fetch failed');
        }

        // 5. Fetch all accounts (for Manufacturer mapping)
        const { data: allAccounts } = await supabase
            .from('accounts')
            .select('id, name, logo_url, relationship_type, account_contacts(id, name, email, mobile_phone, landline_phone, role)')
            .eq('organization_id', organizationId)
            .order('name');

        return {
            deals: finalDeals,
            profile: profile as Profile | null,
            distributors: (distributors || []) as unknown as Account[],
            allAccounts: (allAccounts || []) as unknown as Account[]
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

        const { data: deal, error } = await query.single();

        if (error) {
            console.error('[DealService] deal details fetch failed');
            return null;
        }

        const { data: products } = await supabase
            .from('deal_products')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .order('display_order', { ascending: true });

        const { data: activities } = await supabase
            .from('activities')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        let account: Account | null = null;
        if (deal.account_id) {
            const { data: acc } = await supabase
                .from('accounts')
                .select('*')
                .eq('id', deal.account_id)
                .eq('organization_id', organizationId)
                .single();
            if (acc) {
                const { data: contacts } = await supabase
                    .from('account_contacts')
                    .select('*')
                    .eq('account_id', acc.id)
                    .eq('organization_id', organizationId);
                account = { ...(acc as any as Account), contacts: (contacts || []) as any };
            }
        }

        let owner_profile: Profile | null = null;
        if (deal.owner_id) {
            const { data: profile } = await supabase
                .from('profiles')
                .select('id, full_name, avatar_url, commission_rules')
                .eq('id', deal.owner_id)
                .single();
            if (profile) {
                owner_profile = profile as Profile;
            }
        }

        return {
            ...deal,
            owner_profile,
            deal_products: products ? sortProductsHierarchically(products as DealProduct[]) : [],
            deal_activities: (activities || []) as Activity[],
            account: account
        } as Deal;
    }

    static async createDeal(userId: string, organizationId: string, dealData: Partial<Deal>): Promise<Deal> {
        const supabase = createAdminClient();

        if (dealData.stage === 'won') throw new Error('Conclua a oportunidade pelo fluxo de fechamento.');
        const payload = {
            title: normalizeCasing(dealData.title || '', 'title'),
            account_id: dealData.account_id || null,
            owner_id: userId,
            owner: dealData.owner || 'Me',
            company: normalizeCasing(dealData.company || '', 'name') || null,
            value: dealData.value || 0,
            stage: dealData.stage || 'qualification',
            probability: dealData.probability || 20,
            expected_close_date: dealData.expected_close_date || null,
            description: dealData.description || null,
            organization_id: organizationId
        };

        const { data, error } = await supabase.from('deals').insert([payload]).select().single();
        if (error) throw new Error('Não foi possível salvar a oportunidade.');
        return data as Deal;
    }

    static async updateDeal(userId: string, dealId: string, organizationId: string, updates: Partial<Deal>): Promise<Deal | null> {
        const supabase = createAdminClient();

        // Valid columns for the 'deals' table
        const allowedColumns = [
            'title', 'account_id', 'owner_id', 'owner', 'company', 'value', 'stage',
            'probability', 'expected_close_date', 'description', 'won_at', 'lost_at',
            'loss_reason', 'health_score', 'health_trend', 'risk_factors', 'tags',
            'billing_type', 'distributor_id', 'client_contact_id', 'lead_source',
            'next_step', 'commission_deduction', 'custom_fields'
        ];

        const sanitizedUpdates = Object.entries(updates).reduce((acc, [key, value]) => {
            if (allowedColumns.includes(key)) {
                let val = value === '' ? null : value;
                if (key === 'title') val = normalizeCasing(val as string, 'title');
                if (key === 'company') val = normalizeCasing(val as string, 'name');
                acc[key] = val;
            }
            return acc;
        }, {} as Record<string, any>);

        if (Object.keys(sanitizedUpdates).length === 0) {
            console.warn('⚠️ No valid columns provided for deal update');
            return null;
        }

        const { data: profile_role, error: profileError } = await supabase.from('profiles')
            .select('role,status').eq('id',userId).eq('organization_id',organizationId).single();
        if (profileError || profile_role?.status !== 'active') throw new Error('Perfil indisponível.');
        const isAdminOrManager = ['admin','manager'].includes(profile_role.role);

        if (sanitizedUpdates.stage === 'won') {
            // An ordinary edit of an already won opportunity may retain its
            // stage; transitioning into won must use the transactional closure.
            const { data: existing, error: existingError } = await supabase.from('deals').select('stage')
                .eq('id', dealId).eq('organization_id', organizationId).single();
            if (existingError || existing?.stage !== 'won') throw new Error('Conclua a oportunidade pelo fluxo de fechamento.');
            delete sanitizedUpdates.stage;
            delete sanitizedUpdates.won_at;
        }
        if (sanitizedUpdates.won_at !== undefined) throw new Error('Data de fechamento é definida pelo fluxo de fechamento.');
        let query = supabase
            .from('deals')
            .update(sanitizedUpdates)
            .eq('id', dealId)
            .eq('organization_id', organizationId);
            
        if (!isAdminOrManager) {
            query = query.eq('owner_id', userId);
        }

        const { data, error } = await query.select().single();

        if (error) throw new Error('Não foi possível atualizar a oportunidade.');
        return data as Deal;
    }

    static async updateDealStage(userId: string, dealId: string, organizationId: string, newStage: string, probability?: number) {
        const supabase = createAdminClient();
        const updates: any = { stage: newStage };

        if (probability !== undefined) updates.probability = probability;
        if (newStage === 'won') throw new Error('Conclua a oportunidade pelo fluxo de fechamento.');
        if (newStage === 'lost') { updates.lost_at = new Date().toISOString(); updates.probability = 0; }

        const { data: profile_role, error: profileError } = await supabase.from('profiles')
            .select('role,status').eq('id',userId).eq('organization_id',organizationId).single();
        if (profileError || profile_role?.status !== 'active') throw new Error('Perfil indisponível.');
        const isAdminOrManager = ['admin','manager'].includes(profile_role.role);

        let query = supabase
            .from('deals')
            .update(updates)
            .eq('id', dealId)
            .eq('organization_id', organizationId);

        if (!isAdminOrManager) {
            query = query.eq('owner_id', userId);
        }

        const { data, error } = await query.select().single();
        if (error) throw new Error('Não foi possível atualizar a etapa da oportunidade.');
        return data;
    }

    static async duplicateDeal(userId: string, dealId: string, organizationId: string): Promise<Deal> {
        const { data, error } = await createAdminClient().rpc('crm_duplicate_deal_atomic', {
            p_org: organizationId, p_actor: userId, p_deal: dealId,
        });
        if (error || data?.success !== true || !data.deal?.id) {
            throw new Error(commercialRpcError(error, 'Não foi possível duplicar a oportunidade.'));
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
            unit_price: productData.unit_price || 0,
            quantity: typeof productData.quantity === 'number' ? productData.quantity : 1,
            cost: productData.cost || 0,
            sku: productData.sku || '',
            description: productData.description || '',
            margin: productData.margin || 0,
            manufacturer: productData.manufacturer || '',
            category: productData.category || '',
            subcategory: productData.subcategory || '',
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
            const unitPrice = typeof p.unit_price === 'number' ? p.unit_price : (parseFloat(String(p.unit_price || p.price || 0).replace(/[^0-9.-]+/g, "")) || 0);
            const quantity = typeof p.quantity === 'number' ? p.quantity : (parseFloat(String(p.quantity || 1)) || 1);
            const cost = typeof p.cost === 'number' ? p.cost : (parseFloat(String(p.cost || 0).replace(/[^0-9.-]+/g, "")) || 0);
            const margin = typeof p.margin === 'number' ? p.margin : (parseFloat(String(p.margin || 0)) || 0);

            return {
                product_id: finalProductId,
                external_id: finalExternalId,
                name: p.name || 'Produto Sem Nome',
                unit_price: unitPrice,
                quantity,
                cost,
                sku: p.sku || '',
                description: typeof p.description === 'string' ? p.description : JSON.stringify(p.description || ''),
                margin,
                manufacturer: p.manufacturer || '',
                category: p.category || '',
                subcategory: p.subcategory || '',
                distributor_id: isValidUUID(p.distributor_id) ? p.distributor_id : null,
                ...normalizeDealProductCurrencyFields(p),
                is_bid: !!p.is_bid,
                bid_number: p.bid_number || null,
                bid_validity: p.bid_validity || null,
                display_order: p.display_order || 999,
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
