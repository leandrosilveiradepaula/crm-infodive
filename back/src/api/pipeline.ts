import { importOpportunityItemsArgsSchema, type QuoteItemImport } from '../contracts/quote-item-import';
import { listOpportunityItemsArgsSchema, mutateOpportunityItemsArgsSchema, type OpportunityItemMutation } from '../contracts/opportunity-item';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';
import { requireRequestActor } from '../lib/request-actor';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import { CrmApiError } from '../contracts/api-rpc';
import { roleAllowsPermission } from '../domain/permission-matrix';
import { createOpportunityArgsSchema, deleteOpportunityArgsSchema, listOpportunitiesArgsSchema, loseOpportunityArgsSchema, opportunityStagesArgsSchema, updateOpportunityArgsSchema, winOpportunityArgsSchema, requestClosingEvidenceUploadArgsSchema, confirmClosingEvidenceUploadArgsSchema } from '../contracts/opportunity';
import type { ClosingEvidenceUploadInput, CreateOpportunityInput, UpdateOpportunityInput } from '../contracts/opportunity';
import { requireSessionContext } from '../lib/auth-server';
import { requirePermission } from '../lib/server-authorization';
import { createAdminClient } from '../lib/supabase/admin';
import { logOperationalError } from '../lib/operational-telemetry';
import { createOpportunitiesService, DealService } from '../services/DealService';
import { createClosingEvidenceService } from '../services/ClosingEvidenceService';
import { ProposalService } from '../services/ProposalService';
import { AccountService } from '../services/AccountService';
import { ContactService } from '../services/ContactService';
import { createProductService } from '../services/ProductService';
import { DocumentService } from '../services/DocumentService';
import { HandoverService } from '../services/HandoverService';
import type { DocumentCategory } from '../contracts/document';
import type { Deal, DealProduct } from '../contracts/deal';
import type { Contact } from '../contracts/contact';
import type { Proposal } from '../contracts/proposal';
import type { Handover } from '../contracts/handover';

export async function getAccountContacts(accountId?: string | null): Promise<Contact[]> {
    const { userId, organizationId } = await requireSessionContext();
    return await ContactService.getAccountContacts(userId, organizationId, accountId) as unknown as Contact[];
}

export async function fetchProducts() {
    return createProductService().list(await requireRequestActor());
}

export async function getAccounts() {
    const { userId, organizationId } = await requireSessionContext();
    return await AccountService.getSimpleAccounts(userId, organizationId);
}

export async function addDealProduct(dealId: string, product: Partial<DealProduct>) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    return await DealService.addDealProduct(userId, dealId, organizationId, product);
}

export async function removeDealProduct(itemId: string) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    await DealService.removeDealProduct(userId, itemId, organizationId);
    return true;
}

export async function bulkRemoveDealProducts(itemIds: string[]) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    await DealService.bulkRemoveDealProducts(userId, itemIds, organizationId);
    return true;
}

export async function updateDealProduct(itemId: string, updates: Partial<DealProduct>) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    await DealService.updateDealProduct(userId, itemId, organizationId, updates);
    return true;
}

export async function reorderDealProducts(items: { id: string; display_order: number }[]) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    await DealService.reorderDealProducts(userId, organizationId, items);
    return true;
}

export async function bulkAddDealProducts(dealId: string, products: Partial<DealProduct>[]) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    return await DealService.bulkAddDealProducts(userId, dealId, organizationId, products);
}

export async function fetchProposals(dealId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await ProposalService.fetchProposals(userId, dealId, organizationId);
}

export async function deleteProposal(id: string, dealId?: string) {
    void dealId;
    const { userId, organizationId } = await requireSessionContext();
    await ProposalService.deleteProposal(userId, id, organizationId);
    return true;
}

export async function createProposal(payload: Partial<Proposal> | Record<string, unknown>) {
    const { userId, organizationId } = await requireSessionContext();
    return await ProposalService.createProposal(userId, organizationId, payload as Partial<Proposal>);
}

export async function updateProposal(proposalId: string, updates: Partial<Proposal>) {
    const { userId, organizationId } = await requireSessionContext();
    return await ProposalService.updateProposal(userId, proposalId, organizationId, updates);
}

export async function getOrCreateRoom(dealId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DealService.getOrCreateRoom(userId, dealId, organizationId);
}

// Deal Documents (using generic DocumentService)

export async function getDealDocuments(dealId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DocumentService.getDocuments(userId, organizationId, 'deal', dealId);
}

export async function uploadDealDocument(dealId: string, formData: FormData) {
    const { userId, organizationId } = await requirePermission('deals:edit');

    const file = formData.get('file') as File | null;
    if (!file) throw new Error('Nenhum arquivo enviado.');

    const category = (formData.get('category') as DocumentCategory) || 'outro';
    const description = (formData.get('description') as string) || '';

    const arrayBuffer = await file.arrayBuffer();

    return await DocumentService.uploadDocument(
        userId,
        organizationId,
        'deal',
        dealId,
        {
            name: file.name,
            type: file.type,
            size: file.size,
            arrayBuffer,
        },
        { category, description },
    );
}

export async function getDealDocumentSignedUrl(documentId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await DocumentService.getSignedUrl(userId, organizationId, documentId);
}

export async function deleteDealDocument(documentId: string) {
    const { userId, organizationId } = await requirePermission('deals:edit');
    return await DocumentService.deleteDocument(userId, organizationId, documentId);
}

// Handover

export async function getHandover(dealId: string) {
    const { userId, organizationId } = await requireSessionContext();
    return await HandoverService.getHandover(userId, dealId, organizationId);
}

export async function createHandover(handover: Partial<Handover>) {
    const { userId, organizationId } = await requireSessionContext();
    return await HandoverService.createHandover(userId, organizationId, handover);
}

export async function updateHandover(id: string, updates: Partial<Handover>) {
    const { userId, organizationId } = await requireSessionContext();
    return await HandoverService.updateHandover(userId, id, organizationId, updates);
}

// Proposal Editor

export async function fetchDealForEditor(dealId: string) {
    const { organizationId } = await requireSessionContext();

    const supabase = createAdminClient();
    const { data: deal, error } = await supabase
        .from('deals')
        .select('*, deal_products(*)')
        .eq('id', dealId)
        .eq('organization_id', organizationId)
        .single();

    if (error || !deal) {
        throw new Error('Deal not found or access denied');
    }

    if (deal.owner_id) {
        const { data: profile } = await supabase
            .from('profiles')
            .select('full_name')
            .eq('id', deal.owner_id)
            .single();
        if (profile) {
            deal.owner = profile.full_name;
        }
    }

    return deal as unknown as Deal;
}

export async function fetchDistributorsForEditor() {
    const { organizationId } = await requireSessionContext();

    const supabase = createAdminClient();
    const { data, error } = await supabase
        .from('accounts')
        .select(`
            id, name, cnpj, payment_terms, logo_url, 
            account_branches(id, name, cnpj), 
            account_contacts(id, name, email, mobile_phone, landline_phone, role)
        `)
        .eq('organization_id', organizationId)
        .eq('relationship_type', 'Distribuidor')
        .order('name');

    if (error) {
        logOperationalError('actions.proposal_editor.fetch_distributors', error);
        return [];
    }

    return data || [];
}

export function createPipelineApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createOpportunitiesService>; evidence?: ReturnType<typeof createClosingEvidenceService>; runWithActor?: typeof withActor } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createOpportunitiesService();
    const evidence = deps.evidence ?? createClosingEvidenceService();
    return createDomainRpcHandler('pipeline', {
    getOpportunities: declareRpcOperation({ kind: 'read', schema: listOpportunitiesArgsSchema,
        handler: async (input) => service.list(await requestActor(), input) }),
    getOpportunityStages: declareRpcOperation({ kind: 'read', schema: opportunityStagesArgsSchema,
        handler: async () => service.stages(await requestActor()) }),
    createOpportunity: declareRpcOperation({ kind: 'write', schema: createOpportunityArgsSchema,
        handler: async (input: CreateOpportunityInput) => service.create(await requestActor(), input) }),
    updateOpportunity: declareRpcOperation({ kind: 'write', schema: updateOpportunityArgsSchema,
        handler: async (id: string, input: UpdateOpportunityInput) => service.update(await requestActor(), id, input) }),
    loseOpportunity: declareRpcOperation({ kind: 'write', schema: loseOpportunityArgsSchema,
        idempotency: { authorize: async () => {
            const actor = await requestActor();
            if (!roleAllowsPermission(actor.role, 'deals:close')) throw new CrmApiError('CRM_FORBIDDEN');
            return actor;
        } },
        handler: async (tx: ActorTransaction, id: string, input: unknown) => service.lose(await requestActor(), tx, id, input) }),
    winOpportunity: declareRpcOperation({ kind: 'write', schema: winOpportunityArgsSchema,
        idempotency: { authorize: async () => {
            const actor = await requestActor();
            if (!roleAllowsPermission(actor.role, 'deals:close')) throw new CrmApiError('CRM_FORBIDDEN');
            return actor;
        } },
        handler: async (tx: ActorTransaction, id: string, input: unknown) => service.win(await requestActor(), tx, id, input) }),
    requestClosingEvidenceUpload: declareRpcOperation({ kind: 'write', schema: requestClosingEvidenceUploadArgsSchema,
        handler: async (id: string, input: ClosingEvidenceUploadInput) => evidence.requestUpload(await requestActor(), id, input) }),
    confirmClosingEvidenceUpload: declareRpcOperation({ kind: 'write', schema: confirmClosingEvidenceUploadArgsSchema,
        handler: async (id: string, fileId: string) => evidence.confirmUpload(await requestActor(), id, fileId) }),
    deleteOpportunity: declareRpcOperation({ kind: 'write', schema: deleteOpportunityArgsSchema,
        handler: async (id: string, revision: number) => service.delete(await requestActor(), id, revision) }),
    importOpportunityItems: declareRpcOperation({ kind: 'write', schema: importOpportunityItemsArgsSchema,
        handler: async (id: string, input: QuoteItemImport) => service.importItems(await requestActor(), id, input) }),
    listOpportunityItems: declareRpcOperation({ kind: 'read', schema: listOpportunityItemsArgsSchema,
        handler: async (id: string) => service.listItems(await requestActor(), id) }),
    mutateOpportunityItems: declareRpcOperation({ kind: 'write', schema: mutateOpportunityItemsArgsSchema,
        handler: async (id: string, input: OpportunityItemMutation) => service.mutateItems(await requestActor(), id, input) }),
    getAccountContacts,
    fetchProducts,
    getAccounts,
    addDealProduct,
    removeDealProduct,
    bulkRemoveDealProducts,
    updateDealProduct,
    reorderDealProducts,
    bulkAddDealProducts,
    fetchProposals,
    deleteProposal,
    createProposal,
    updateProposal,
    getOrCreateRoom,
    getDealDocuments,
    uploadDealDocument,
    getDealDocumentSignedUrl,
    deleteDealDocument,
    getHandover,
    createHandover,
    updateHandover,
    fetchDealForEditor,
    fetchDistributorsForEditor,
    }, { withActor: deps.runWithActor });
}
export const handlePipelineApi = createPipelineApi();
