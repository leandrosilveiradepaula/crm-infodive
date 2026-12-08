import { createAdminClient } from '@/lib/supabase/admin';
import type { Proposal } from '@/types/proposal';
import { commercialRpcError, readCommercialRows } from '../lib/commercial-rpc-errors';

type ProposalReadRow = Omit<Proposal, 'createdAt' | 'updatedAt' | 'dealId' | 'content'> & {
    created_at: string;
    updated_at?: string;
    content?: Proposal['content'];
    content_json?: Proposal['content'] | null;
};

export class ProposalService {
    static async fetchProposals(userId: string, dealId: string, organizationId: string): Promise<Proposal[]> {
        const supabase = createAdminClient();

        const { data: profile, error: profileError } = await supabase
            .from('profiles').select('role,status')
            .eq('id', userId).eq('organization_id', organizationId).single();
        if (profileError || profile?.status !== 'active') throw new Error('Perfil indisponível.');

        // Apply the same visibility rule as DealService to the linked deal in each read.
        let query = supabase.from('proposals')
            .select('*, visible_deal:deals!proposals_deal_id_fkey!inner()')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .eq('visible_deal.organization_id', organizationId);
        if (!['admin', 'manager'].includes(profile.role)) {
            query = query.eq('visible_deal.owner_id', userId);
        }

        query.order('created_at', { ascending: false }).order('id');
        const proposals = await readCommercialRows<ProposalReadRow>(
            async (from, to) => query.range(from, to),
            'Não foi possível carregar as propostas.',
        );
        return proposals.map(p => ({
            ...p,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
            dealId: p.deal_id,
            content: p.content_json ?? p.content,
        })) as Proposal[];
    }

    static async updateProposal(userId: string, proposalId: string, organizationId: string, updates: Partial<Proposal>): Promise<Proposal> {
        const lifecycle: Record<string, unknown> = {};
        if (updates.status !== undefined) lifecycle.status = updates.status;
        if (updates.allow_signature !== undefined) lifecycle.allow_signature = updates.allow_signature;
        const { data, error } = await createAdminClient().rpc('crm_update_proposal_lifecycle', {
            p_org: organizationId, p_actor: userId, p_proposal: proposalId, p_updates: lifecycle,
        });
        if (error || data?.id !== proposalId || data.organization_id !== organizationId) {
            throw new Error(commercialRpcError(error, 'Atualização da proposta não confirmada.'));
        }
        return { ...data, content: data.content_json ?? data.content, createdAt: data.created_at,
            updatedAt: data.updated_at, dealId: data.deal_id, sentAt: data.sent_at,
            viewedAt: data.viewed_at, signedAt: data.signed_at } as Proposal;
    }

    static async deleteProposal(userId: string, id: string, organizationId: string) {
        const { data, error } = await createAdminClient().rpc('crm_delete_draft_proposal', {
            p_org: organizationId, p_actor: userId, p_proposal: id,
        });
        if (error || data?.success !== true || data.id !== id) throw new Error(commercialRpcError(error, 'Exclusão da proposta não confirmada.'));
        return true;
    }

    static async createProposal(userId: string, organizationId: string, payload: Partial<Proposal>): Promise<Proposal> {
        const supabase = createAdminClient();
        if (payload.status !== undefined && payload.status !== 'draft') throw new Error('Crie um rascunho antes de emitir a proposta.');
        const insertData = {
            title: payload.title, account_id: payload.accountId || (payload as any).account_id,
            lead_id: payload.leadId, customer_id: payload.customerId,
            company_name: payload.company_name || payload.customerName,
            template_id: (payload as any).template_id || payload.template,
            content_json: (payload as any).content_json || payload.content,
            products_json: payload.products_json || payload.products,
            terms: payload.terms, subtotal: payload.subtotal, discount: payload.discount,
            total: payload.total, valid_until: payload.validUntil,
        };
        const { data, error } = await supabase.rpc('crm_create_proposal_draft', {
            p_org: organizationId, p_actor: userId, p_deal: payload.dealId || payload.deal_id || null,
            p_editor: false, p_payload: insertData,
        });
        if (error || !data?.id || !data.number || data.status !== 'draft' || data.organization_id !== organizationId) {
            throw new Error(commercialRpcError(error, 'Criação da proposta não confirmada.'));
        }

        return {
            ...data,
            content: data.content_json ?? data.content,
            createdAt: data.created_at,
            updatedAt: data.updated_at,
            dealId: data.deal_id
        } as Proposal;
    }
}
