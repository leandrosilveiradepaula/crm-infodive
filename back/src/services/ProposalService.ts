import { createAdminClient } from '../lib/supabase/admin';
import type { Proposal } from '../contracts/proposal';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { logOperationalError } from '../lib/operational-telemetry';

export class ProposalService {
    static async fetchProposals(userId: string, dealId: string, organizationId: string): Promise<Proposal[]> {
        const supabase = createAdminClient();

        // 2. Fetch proposals strictly within the user's organization
        const { data, error } = await supabase
            .from('proposals')
            .select('*')
            .eq('deal_id', dealId)
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        if (error) {
            logOperationalError('service.proposal.fetch', error);
            return [];
        }

        const rows = (data || []) as Array<(typeof data extends Array<infer R> ? R : never) & { content?: unknown }>;
        return rows.map((p) => ({
            ...p,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
            dealId: p.deal_id,
            content: p.content_json ?? p.content,
        })) as unknown as Proposal[];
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
            viewedAt: data.viewed_at, signedAt: data.signed_at } as unknown as Proposal;
    }

    static async deleteProposal(userId: string, id: string, organizationId: string) {
        const { data, error } = await createAdminClient().rpc('crm_delete_draft_proposal', {
            p_org: organizationId, p_actor: userId, p_proposal: id,
        });
        if (error || data?.success !== true || data.id !== id) throw new Error(commercialRpcError(error, 'Exclusão da proposta não confirmada.'));
        return true;
    }

    static async createProposal(
        userId: string,
        organizationId: string,
        payload: Partial<Proposal> & { account_id?: string; template_id?: string; content_json?: Proposal['content'] }
    ): Promise<Proposal> {
        const supabase = createAdminClient();
        if (payload.status !== undefined && payload.status !== 'draft') throw new Error('Crie um rascunho antes de emitir a proposta.');
        const insertData = {
            title: payload.title, account_id: payload.accountId || payload.account_id,
            lead_id: payload.leadId, customer_id: payload.customerId,
            company_name: payload.company_name || payload.customerName,
            template_id: payload.template_id || payload.template,
            content_json: payload.content_json || payload.content,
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
        } as unknown as Proposal;
    }
}
