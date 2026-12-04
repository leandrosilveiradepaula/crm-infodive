import { createDomainRpcHandler } from './rpc-handler';
import { PROPOSAL_STATUS } from '../contracts/constants';
import type { Proposal, ProposalProduct, ProposalSection, ProposalStatus } from '../contracts/proposal';
import { requireSessionContext } from '../lib/auth-server';
import { ProposalService } from '../services/ProposalService';
import { logOperationalError } from '../lib/operational-telemetry';

export async function getProposals(dealId: string): Promise<Proposal[]> {
    const { userId, organizationId } = await requireSessionContext();
    return await ProposalService.fetchProposals(userId, dealId, organizationId);
}

export async function createProposalAction(proposalData: Partial<Proposal>) {
    const { userId, organizationId } = await requireSessionContext();

    try {
        const data = await ProposalService.createProposal(userId, organizationId, {
            dealId: proposalData.dealId,
            accountId: proposalData.accountId,
            leadId: proposalData.leadId,
            customerId: proposalData.customerId || proposalData.accountId || proposalData.leadId,
            title: proposalData.title,
            company_name: proposalData.customerName || 'Cliente',
            template: proposalData.template || 'commercial',
            status: PROPOSAL_STATUS.DRAFT,
            content: { sections: proposalData.sections },
            products: proposalData.products,
            terms: proposalData.terms,
            subtotal: proposalData.subtotal,
            discount: proposalData.discount,
            total: proposalData.total,
            validUntil: proposalData.validUntil,
        });

        const p = data as unknown as Record<string, unknown>;
        const contentObj = (p.content || p.content_json || {}) as Record<string, unknown>;
        const mapped: Proposal = {
            id: p.id as string,
            deal_id: p.deal_id as string,
            number: p.number as string,
            title: p.title as string,
            content: contentObj,
            dealId: p.deal_id as string,
            accountId: p.account_id as string | undefined,
            leadId: p.lead_id as string | undefined,
            customerId: (p.customer_id || p.account_id || p.lead_id) as string | undefined,
            customerName: (p.company_name as string) || 'Cliente',
            customerEmail: (p.customer_email as string) || '',
            status: p.status as ProposalStatus,
            template: (p.template_id || p.template || 'commercial') as string,
            version: p.version as number,
            sections: (contentObj?.sections as ProposalSection[]) || [],
            products: (p.products || p.products_json || []) as ProposalProduct[],
            terms: (p.terms as string) || '',
            subtotal: Number(p.subtotal) || 0,
            discount: Number(p.discount) || 0,
            discountPercentage: 0,
            tax: 0,
            taxPercentage: 0,
            total: Number(p.total) || 0,
            validUntil: (p.valid_until || p.validUntil) as string | undefined,
            createdBy: (p.created_by || p.createdBy) as string | undefined,
            createdAt: (p.created_at || p.createdAt) as string,
            updatedAt: (p.updated_at || p.updatedAt) as string | undefined,
            versions: [],
            includeTerms: true,
            includeLogo: true,
            includeSignature: true,
        };

        return { success: true as const, data: mapped };
    } catch (error: unknown) {
        logOperationalError('actions.proposals.create', error);
        const message = error instanceof Error ? error.message : 'Não foi possível criar a proposta.';
        return { success: false as const, error: message };
    }
}

export async function updateProposalAction(id: string, updates: Partial<Proposal>) {
    const { userId, organizationId } = await requireSessionContext();

    try {
        const data = await ProposalService.updateProposal(userId, id, organizationId, {
            status: updates.status,
            allow_signature: updates.allow_signature,
        });
        return { success: true as const, data };
    } catch (error: unknown) {
        logOperationalError('actions.proposals.update', error);
        const message = error instanceof Error ? error.message : 'Não foi possível atualizar a proposta.';
        return { success: false as const, error: message };
    }
}

export async function deleteProposalAction(id: string, dealId?: string) {
    void dealId;
    const { userId, organizationId } = await requireSessionContext();

    try {
        await ProposalService.deleteProposal(userId, id, organizationId);
        return { success: true as const };
    } catch (error: unknown) {
        logOperationalError('actions.proposals.delete', error);
        const message = error instanceof Error ? error.message : 'Não foi possível excluir a proposta.';
        return { success: false as const, error: message };
    }
}

export const handleProposalsApi = createDomainRpcHandler('proposals', {
    getProposals,
    createProposalAction,
    updateProposalAction,
    deleteProposalAction,
});
