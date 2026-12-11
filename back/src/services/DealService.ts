import { createAdminClient } from '../lib/supabase/admin';
import { sortProductsHierarchically } from '../contracts/productSorting';
import { normalizeCasing } from '../contracts/string-utils';
import { Deal, DealProduct } from '../contracts/deal';
import { Profile } from '../contracts/profile';
import { Account } from '../contracts/account';
import { normalizeDealProductCurrencyFields } from '../contracts/dealProductCurrencyPayload';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { logOperationalError } from '../lib/operational-telemetry';
import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import { opportunityItemMutationSchema, type OpportunityItemRecord, type OpportunityItemsSnapshot } from '../contracts/opportunity-item';
import { priceOpportunityItem, totalOpportunityItems } from '../domain/opportunity-item';
import { quoteItemImportSchema, type QuoteItemImportReport } from '../contracts/quote-item-import';
import { prepareQuoteItem } from '../domain/quote-item-import';
import { findCatalogProductsBySku } from '../repositories/catalog-repository';
import * as itemRepository from '../repositories/opportunity-items-repository';
import { buildClosingOrders, missingClosingRequirements } from '../domain/opportunity-closing';
import { findProposal } from '../repositories/proposals-repository';
import { insertClosingOrder } from '../repositories/sales-orders-repository';
import { findStoredFileById } from '../repositories/stored-files-repository';
import { createOpportunitySchema, loseOpportunitySchema, opportunityPeriodSchema, updateOpportunitySchema, winOpportunitySchema, type WonOpportunity, type OpportunityRecord, type OpportunitySnapshot, type OpportunityStage } from '../contracts/opportunity';
import { ActorUnavailableError, withActor, type Actor, type ActorTransaction } from '../db/actor';
import { canTransitionOpportunity, cloneOpportunityValues, decimalInputToCents, isOpenOpportunity, matchesOpportunityPeriod, OPPORTUNITY_STAGES, opportunityProbability, opportunityStagnation, totalOpportunities } from '../domain/opportunity';
import { permissionScope } from '../domain/permission-matrix';
import type { OpportunityRow } from '../db/schema';
import { requireActorPermission } from '../lib/server-authorization';
import { hasDatabaseErrorCode } from '../lib/database-error';
import * as opportunityRepository from '../repositories/opportunities-repository';
import { findAlertThresholds } from '../repositories/organizations-repository';
import { createOpportunityFollowUp, releaseOpportunityActivities } from './opportunity-follow-up';

/** The values an Item copies: everything but its own identifiers, which the insert creates again. */
function itemCopyValues(item: OpportunityItemRecord): Omit<OpportunityItemRecord, 'id' | 'sku' | 'product_id'> {
    const copy: Partial<OpportunityItemRecord> = { ...item, parent_id: null };
    delete copy.id;
    delete copy.sku;
    delete copy.product_id;
    return copy as Omit<OpportunityItemRecord, 'id' | 'sku' | 'product_id'>;
}
import { totalPredictedCommission } from '../domain/commission';
import { calculateOpportunityCommissions } from './commission-calculation';

export function createOpportunitiesService(deps: { runWithActor?: typeof withActor; now?: () => Date } = {}) {
    const now = deps.now ?? (() => new Date());
    async function run<T>(actor: Actor, work: Parameters<typeof withActor<T>>[1]) {
        try { return await (deps.runWithActor ?? withActor)(actor, work); }
        catch (error) {
            if (error instanceof ActorUnavailableError) throw new CrmApiError('CRM_UNAUTHENTICATED');
            if (hasDatabaseErrorCode(error, '23503') || hasDatabaseErrorCode(error, '23001')) throw new CrmApiError('CRM_CONFLICT', 'Existem vínculos que impedem esta operação.');
            throw error;
        }
    }
    async function lockEditableOpportunity(actor: Actor, tx: ActorTransaction, id: string, revision: number) {
        const deal = await opportunityRepository.lockOpportunity(tx, id);
        if (!deal) throw new CrmApiError('CRM_NOT_FOUND');
        requireActorPermission(actor, 'deals:edit', { organizationId: deal.organization_id, ownerId: deal.owner_id });
        if (!isOpenOpportunity(deal.stage)) throw new CrmApiError('CRM_CONFLICT', 'A oportunidade está encerrada.');
        if (deal.revision !== revision) throw new CrmApiError('CRM_CONFLICT');
        return deal;
    }

    async function saveItemTotal(tx: ActorTransaction, deal: OpportunityRow): Promise<OpportunityItemsSnapshot> {
        const items = await itemRepository.listItems(tx, deal.id);
        const value = totalOpportunityItems(items, deal.currency);
        const saved = await opportunityRepository.updateOpportunityRow(tx, deal, { value_cents: value }, now());
        if (!saved) throw new CrmApiError('CRM_CONFLICT');
        return { items, revision: saved.revision, value_cents: value, currency: saved.currency };
    }

    function project(row: opportunityRepository.OpportunityWithOwner, stagnationDays?: number): OpportunityRecord {
        const iso = (value: Date | null) => value ? new Date(value).toISOString() : null;
        return { id: row.id, organization_id: row.organization_id, owner_id: row.owner_id, owner_name: row.owner_name ?? '',
            account_id: row.account_id, title: row.title, company: row.company, description: row.description,
            stage: row.stage, probability: opportunityProbability(row.stage), value_cents: opportunityRepository.numericToCents(row.value),
            currency: row.currency, is_new_client: row.is_new_client, expected_close_date: row.expected_close_date, won_at: iso(row.won_at), lost_at: iso(row.lost_at),
            loss_reason: row.loss_reason, loss_notes: row.loss_notes,
            stage_changed_at: new Date(row.stage_changed_at).toISOString(), ...opportunityStagnation(row.stage, new Date(row.stage_changed_at), now(), stagnationDays),
            has_items: row.has_items, revision: row.revision, created_at: new Date(row.created_at).toISOString(), updated_at: new Date(row.updated_at).toISOString() };
    }
    return {
        stages(actor: Actor) {
            if (!permissionScope(actor.role, 'deals:read')) throw new CrmApiError('CRM_FORBIDDEN');
            return OPPORTUNITY_STAGES;
        },
        async list(actor: Actor, input: unknown = {}): Promise<OpportunitySnapshot> {
            const scope = permissionScope(actor.role, 'deals:read');
            if (!scope) throw new CrmApiError('CRM_FORBIDDEN');
            const parsed = opportunityPeriodSchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const search = parsed.data.search.toLocaleLowerCase('pt-BR');
            return run(actor, async (tx) => {
                const thresholds = await findAlertThresholds(tx);
                const visible = (await opportunityRepository.listOpportunities(tx, { ownerId: scope === 'own' ? actor.userId : undefined, wonOnly: scope === 'won' })).map((row) => project(row, thresholds.opportunity_stagnation_days));
                const deals = visible.filter((row) => matchesOpportunityPeriod(row, parsed.data.quarters)
                    && `${row.title} ${row.company}`.toLocaleLowerCase('pt-BR').includes(search));
                const inStage = (stage: OpportunityStage) => totalOpportunities(deals.filter((row) => row.stage === stage));
                const commissions = await calculateOpportunityCommissions(tx, deals.filter((row) => row.stage !== 'lost')
                    .map((row) => ({ id: row.id, ownerId: row.owner_id, isNewAccount: row.is_new_client })));
                const commission = { by_opportunity: Object.fromEntries(commissions), ...totalPredictedCommission(deals.map((row) => ({
                    stage: row.stage, probability: row.probability, commissionCents: commissions.get(row.id) ?? 0,
                }))) };
                return { commission, deals, stages: OPPORTUNITY_STAGES, total_count: visible.length,
                    open_totals: totalOpportunities(deals.filter((row) => isOpenOpportunity(row.stage))),
                    stage_totals: { qualification: inStage('qualification'), proposal: inStage('proposal'),
                        negotiation: inStage('negotiation'), won: inStage('won'), lost: inStage('lost') } };
            });
        },
        async create(actor: Actor, input: unknown): Promise<OpportunityRecord> {
            requireActorPermission(actor, 'deals:create', { organizationId: actor.organizationId, ownerId: actor.userId });
            const parsed = createOpportunitySchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return run(actor, async (tx) => {
                const account = parsed.data.account_id ? await opportunityRepository.opportunityAccount(tx, parsed.data.account_id) : null;
                if (parsed.data.account_id && !account) throw new CrmApiError('CRM_NOT_FOUND', 'Conta não encontrada.');
                const company = account?.name ?? parsed.data.company?.trim();
                if (!company) throw new CrmApiError('CRM_VALIDATION', 'Informe a empresa da oportunidade.');
                const row = await opportunityRepository.insertOpportunity(tx, { ...parsed.data,
                    title: normalizeCasing(parsed.data.title, 'title'), company: normalizeCasing(company, 'name'),
                    account_id: account?.id ?? null, expected_close_date: parsed.data.expected_close_date ?? null,
                    value_cents: decimalInputToCents(parsed.data.estimated_value) });
                await createOpportunityFollowUp(tx, row, 'created', now());
                const { opportunity_stagnation_days: stagnationDays } = await findAlertThresholds(tx);
                return project({ ...row, has_items: false, owner_name: await opportunityRepository.opportunityOwnerName(tx, row.owner_id) }, stagnationDays);
            });
        },
        /** FR-44 (13.10): a won or lost Opportunity becomes an open copy in the first stage, owned by the one who clones it. */
        async clone(actor: Actor, id: string): Promise<OpportunityRecord> {
            requireActorPermission(actor, 'deals:create', { organizationId: actor.organizationId, ownerId: actor.userId });
            if (!z.uuid().safeParse(id).success) throw new CrmApiError('CRM_VALIDATION');
            return run(actor, async (tx) => {
                // Read under the actor's RLS: a Seller only clones what they can already see.
                const source = await opportunityRepository.lockOpportunity(tx, id);
                if (!source) throw new CrmApiError('CRM_NOT_FOUND');
                if (isOpenOpportunity(source.stage)) throw new CrmApiError('CRM_CONFLICT', 'Só Oportunidade ganha ou perdida pode ser clonada.');
                const row = await opportunityRepository.insertOpportunity(tx, cloneOpportunityValues({
                    ...source, value_cents: opportunityRepository.numericToCents(source.value),
                }), actor.userId);
                const sourceItems = await itemRepository.listItems(tx, id);
                const copies = await itemRepository.addItems(tx, row.id, sourceItems.map((item) => ({
                    item: itemCopyValues(item), sku: item.sku ?? null, productId: item.product_id ?? null,
                })));
                // Children point at the copies of their parents, which exist only after the insert.
                const copyIdOf = new Map(sourceItems.map((item, index) => [item.id, copies[index].id]));
                for (const [index, item] of sourceItems.entries()) {
                    if (!item.parent_id) continue;
                    const parentId = copyIdOf.get(item.parent_id) ?? null;
                    await itemRepository.editItem(tx, row.id, copies[index], { ...itemCopyValues(copies[index]), parent_id: parentId });
                }
                await createOpportunityFollowUp(tx, row, 'created', now());
                return project({ ...row, has_items: copies.length > 0, owner_name: await opportunityRepository.opportunityOwnerName(tx, row.owner_id) });
            });
        },
        async update(actor: Actor, id: unknown, input: unknown): Promise<OpportunityRecord> {
            if (!permissionScope(actor.role, 'deals:edit')) throw new CrmApiError('CRM_FORBIDDEN');
            const parsed = updateOpportunitySchema.safeParse(input);
            if (!z.uuid().safeParse(id).success || !parsed.success) throw new CrmApiError('CRM_VALIDATION');
            return run(actor, async (tx) => {
                const previous = await opportunityRepository.lockOpportunity(tx, id as string);
                if (!previous) throw new CrmApiError('CRM_NOT_FOUND');
                requireActorPermission(actor, 'deals:edit', { organizationId: previous.organization_id, ownerId: previous.owner_id });
                if (!isOpenOpportunity(previous.stage)) throw new CrmApiError('CRM_CONFLICT', 'Oportunidade encerrada não pode voltar ao funil.');
                if (previous.revision !== parsed.data.revision) throw new CrmApiError('CRM_CONFLICT');
                const hasItems = await opportunityRepository.opportunityHasItems(tx, id as string);
                if (hasItems && (parsed.data.estimated_value !== undefined
                    || (parsed.data.currency !== undefined && parsed.data.currency !== previous.currency))) {
                    throw new CrmApiError('CRM_CONFLICT', 'O valor e a moeda são definidos pelos Itens da oportunidade.');
                }
                const { revision: _revision, estimated_value, ...fields } = parsed.data;
                void _revision;
                const accountId = fields.account_id === undefined ? previous.account_id : fields.account_id;
                const account = accountId ? await opportunityRepository.opportunityAccount(tx, accountId) : null;
                if (accountId && !account) throw new CrmApiError('CRM_NOT_FOUND', 'Conta não encontrada.');
                const company = account?.name ?? fields.company ?? previous.company;
                if (!company.trim()) throw new CrmApiError('CRM_VALIDATION');
                const row = await opportunityRepository.updateOpportunityRow(tx, previous, { ...fields,
                    ...(fields.title ? { title: normalizeCasing(fields.title, 'title') } : {}),
                    company: normalizeCasing(company, 'name'), account_id: accountId,
                    ...(estimated_value !== undefined ? { value_cents: decimalInputToCents(estimated_value) } : {}),
                }, now());
                if (!row) throw new CrmApiError('CRM_CONFLICT');
                if (row.stage !== previous.stage) await createOpportunityFollowUp(tx, row, 'stage_changed', now());
                const { opportunity_stagnation_days: stagnationDays } = await findAlertThresholds(tx);
                return project({ ...row, has_items: hasItems, owner_name: await opportunityRepository.opportunityOwnerName(tx, row.owner_id) }, stagnationDays);
            });
        },
        async listItems(actor: Actor, id: string): Promise<OpportunityItemsSnapshot> {
            if (!permissionScope(actor.role, 'items:read')) throw new CrmApiError('CRM_FORBIDDEN');
            if (!z.uuid().safeParse(id).success) throw new CrmApiError('CRM_VALIDATION');
            return run(actor, async tx => {
                const deal = await opportunityRepository.findOpportunity(tx, id);
                if (!deal) throw new CrmApiError('CRM_NOT_FOUND');
                requireActorPermission(actor, 'items:read', {
                    organizationId: deal.organization_id, ownerId: deal.owner_id, opportunityStatus: deal.stage,
                });
                const items = await itemRepository.listItems(tx, id);
                return { items, revision: deal.revision, value_cents: opportunityRepository.numericToCents(deal.value), currency: deal.currency };
            });
        },
        async mutateItems(actor: Actor, id: string, input: unknown): Promise<OpportunityItemsSnapshot> {
            if (!permissionScope(actor.role, 'deals:edit')) throw new CrmApiError('CRM_FORBIDDEN');
            const parsed = opportunityItemMutationSchema.safeParse(input);
            if (!z.uuid().safeParse(id).success || !parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const change = parsed.data;
            return run(actor, async tx => {
                const deal = await lockEditableOpportunity(actor, tx, id, change.revision);
                const current = await itemRepository.listItems(tx, id);
                const previous = change.action === 'add' ? undefined : current.find(item => item.id === change.id);
                if (change.action !== 'add' && !previous) throw new CrmApiError('CRM_NOT_FOUND', 'Item não encontrado.');
                if (change.action === 'remove') {
                    if (!await itemRepository.removeItem(tx, id, previous!)) throw new CrmApiError('CRM_CONFLICT');
                } else {
                    if (change.item.parent_id && !current.some(item => item.id === change.item.parent_id)) {
                        throw new CrmApiError('CRM_VALIDATION', 'O pacote deve pertencer à mesma oportunidade.');
                    }
                    if (change.item.distributor_id && !await itemRepository.isDistributor(tx, change.item.distributor_id)) {
                        throw new CrmApiError('CRM_VALIDATION', 'Selecione um Distribuidor da organização.');
                    }
                    const item = priceOpportunityItem(change.item, previous);
                    if (previous) {
                        if (!await itemRepository.editItem(tx, id, previous, item)) throw new CrmApiError('CRM_CONFLICT');
                    } else {
                        await itemRepository.addItem(tx, id, item);
                    }
                }

                return saveItemTotal(tx, deal);
            });
        },
        async importItems(actor: Actor, id: string, input: unknown): Promise<QuoteItemImportReport> {
            if (!permissionScope(actor.role, 'deals:edit')) throw new CrmApiError('CRM_FORBIDDEN');
            const parsed = quoteItemImportSchema.safeParse(input);
            if (!z.uuid().safeParse(id).success || !parsed.success) throw new CrmApiError('CRM_VALIDATION');
            const { revision, rows } = parsed.data;
            return run(actor, async tx => {
                const deal = await lockEditableOpportunity(actor, tx, id, revision);
                requireActorPermission(actor, 'products:read', { organizationId: deal.organization_id });
                const skus = [...new Set(rows.map(row => row.sku.trim().toLowerCase()).filter(sku => sku.length > 0 && sku.length <= 300))];
                const products = new Map((await findCatalogProductsBySku(tx, skus)).map(product => [product.sku, product]));
                const accepted: Parameters<typeof itemRepository.addItems>[2][number][] = [];
                const rejected: QuoteItemImportReport['rejected'] = [];
                for (const row of rows) {
                    try {
                        const product = products.get(row.sku.trim().toLowerCase());
                        const { item, sku } = prepareQuoteItem(row, product?.name);
                        const priced = priceOpportunityItem(item);
                        totalOpportunityItems([{ ...priced, id: String(row.line) }], deal.currency);
                        accepted.push({ item: priced, sku, productId: product?.id ?? null });
                    } catch (error) {
                        if (!(error instanceof CrmApiError) || error.code !== 'CRM_VALIDATION') throw error;
                        rejected.push({ line: row.line, reason: error.message });
                    }
                }
                if (!accepted.length) {
                    const items = await itemRepository.listItems(tx, id);
                    const snapshot = { items, revision: deal.revision, value_cents: opportunityRepository.numericToCents(deal.value), currency: deal.currency };
                    return { imported: 0, rejected, snapshot };
                }
                await itemRepository.addItems(tx, id, accepted);
                return { imported: accepted.length, rejected, snapshot: await saveItemTotal(tx, deal) };
            });
        },
        /** Runs inside the idempotent transaction opened by the controller (AD-19). */
        async lose(actor: Actor, tx: ActorTransaction, id: string, input: unknown): Promise<OpportunityRecord> {
            if (!permissionScope(actor.role, 'deals:close')) throw new CrmApiError('CRM_FORBIDDEN');
            const parsed = loseOpportunitySchema.safeParse(input);
            if (!parsed.success) {
                const missingReason = parsed.error.issues.some((issue) => issue.path[0] === 'reason');
                throw new CrmApiError('CRM_VALIDATION', missingReason ? 'Informe o motivo da perda.' : undefined);
            }
            const previous = await opportunityRepository.lockOpportunity(tx, id);
            if (!previous) throw new CrmApiError('CRM_NOT_FOUND');
            requireActorPermission(actor, 'deals:close', { organizationId: previous.organization_id, ownerId: previous.owner_id });
            if (!canTransitionOpportunity(previous.stage, 'lost')) throw new CrmApiError('CRM_CONFLICT', 'Apenas Oportunidade aberta pode ser perdida.');
            if (previous.revision !== parsed.data.revision) throw new CrmApiError('CRM_CONFLICT');
            const row = await opportunityRepository.markOpportunityLost(tx, previous, parsed.data, now());
            if (!row) throw new CrmApiError('CRM_CONFLICT');
            return project({ ...row, has_items: await opportunityRepository.opportunityHasItems(tx, id), owner_name: await opportunityRepository.opportunityOwnerName(tx, row.owner_id) });
        },
        /** Runs inside the idempotent transaction opened by the controller (AD-19). */
        async win(actor: Actor, tx: ActorTransaction, id: string, input: unknown): Promise<WonOpportunity> {
            if (!permissionScope(actor.role, 'deals:close')) throw new CrmApiError('CRM_FORBIDDEN');
            const parsed = winOpportunitySchema.safeParse(input);
            if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', 'Informe o Tipo de faturamento.');
            const { revision, billing_type: billingType, evidence_file_id: evidenceFileId, evidence_proposal_id: evidenceProposalId } = parsed.data;
            if (evidenceFileId && evidenceProposalId) throw new CrmApiError('CRM_VALIDATION', 'Informe só uma Evidência de fechamento.');
            const previous = await opportunityRepository.lockOpportunity(tx, id);
            if (!previous) throw new CrmApiError('CRM_NOT_FOUND');
            requireActorPermission(actor, 'deals:close', { organizationId: previous.organization_id, ownerId: previous.owner_id });
            if (!canTransitionOpportunity(previous.stage, 'won')) throw new CrmApiError('CRM_CONFLICT', 'Apenas Oportunidade aberta pode ser ganha.');
            if (previous.revision !== revision) throw new CrmApiError('CRM_CONFLICT');

            const items = await itemRepository.listItems(tx, id);
            const evidence = evidenceFileId ? await findStoredFileById(tx, evidenceFileId) : null;
            // Read under the actor's RLS, so it is of the same Organization.
            const signedProposal = evidenceProposalId ? await findProposal(tx, evidenceProposalId) ?? null : null;
            const missing = missingClosingRequirements(id, evidence, items.length, signedProposal);
            if (missing.length) throw new CrmApiError('CRM_VALIDATION', 'Para ganhar a Oportunidade falta: ' + missing.join('; ') + '.');
            const closingOrders = buildClosingOrders(items, billingType);

            // The Opportunity turns won first: the database only accepts closing Orders of a won one.
            const closingEvidence = evidence ? { fileId: evidence.id } : { proposalId: signedProposal!.id };
            const row = await opportunityRepository.markOpportunityWon(tx, previous, { billingType, evidence: closingEvidence }, now());
            if (!row) throw new CrmApiError('CRM_CONFLICT');
            const orders: WonOpportunity['orders'] = [];
            for (const order of closingOrders) orders.push(await insertClosingOrder(tx, id, order));
            const opportunity = project({ ...row, has_items: true, owner_name: await opportunityRepository.opportunityOwnerName(tx, row.owner_id) });
            return { opportunity, orders };
        },
        async delete(actor: Actor, id: string, revision: number) {
            requireActorPermission(actor, 'deals:delete', { organizationId: actor.organizationId, hasLinks: false });
            if (!z.uuid().safeParse(id).success || !z.number().int().positive().safeParse(revision).success) throw new CrmApiError('CRM_VALIDATION');
            return run(actor, async (tx) => {
                const row = await opportunityRepository.lockOpportunity(tx, id);
                if (!row) throw new CrmApiError('CRM_NOT_FOUND');
                if (!isOpenOpportunity(row.stage) || row.revision !== revision) throw new CrmApiError('CRM_CONFLICT');
                await releaseOpportunityActivities(tx, id);
                if (!await opportunityRepository.deleteOpportunityRow(tx, row)) throw new CrmApiError('CRM_CONFLICT');
                return { id };
            });
        },
    };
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
        const { data: currentUserProfile } = await supabase
            .from('profiles')
            .select('role,status')
            .eq('id', userId).eq('organization_id', organizationId).eq('status','active')
            .single();

        const isAdminOrManager = ['admin','manager'].includes(currentUserProfile?.role ?? '');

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
            logOperationalError('service.deal.fetch_pipeline', error);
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
            const ownerProfile = d.owner_id ? (profilesMap[d.owner_id] || null) : null;
            const accountData = (d as unknown as { account_data?: { name?: string | null } | null }).account_data;
            return {
                ...d,
                owner_profile: ownerProfile,
                owner: ownerProfile?.full_name || d.owner || 'Desconhecido',
                company: accountData?.name || d.company || 'Cliente',
                deal_products: sortProductsHierarchically((d.deal_products || []) as unknown as DealProduct[])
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
            logOperationalError('service.deal.fetch_distributors', distError);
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
            logOperationalError('service.deal.fetch_details', error);
            return null;
        }

        const { data: products } = await supabase
            .from('deal_products')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .order('display_order', { ascending: true });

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
                account = { ...(acc as unknown as Account), contacts: (contacts || []) as unknown as Account['contacts'] };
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
        if (error || !data?.id) throw new Error(commercialRpcError(error, 'Não foi possível atualizar a oportunidade.'));
        return data as unknown as Deal;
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
        const dealRow = data?.deal && typeof data.deal === 'object' && !Array.isArray(data.deal)
            ? (data.deal as Record<string, unknown>)
            : null;
        if (error || data?.success !== true || !dealRow?.id) {
            throw new Error(commercialRpcError(error, 'Não foi possível duplicar a oportunidade.'));
        }
        return dealRow as unknown as Deal;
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

    static async bulkAddDealProducts(userId: string, dealId: string, organizationId: string, products: Array<Partial<DealProduct>>): Promise<DealProduct[]> {
        const supabase = createAdminClient();

        const isValidUUID = (id: unknown): id is string =>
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

}
