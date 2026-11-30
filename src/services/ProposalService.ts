import { createAdminClient } from '@/lib/supabase/admin';
import type { Proposal } from '@/types/proposal';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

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
            console.error('[ProposalService] proposals fetch failed');
            return [];
        }

        return (data || []).map((p: any) => ({
            ...p,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
            dealId: p.deal_id,
            content: p.content_json ?? p.content,
        })) as Proposal[];
    }

    static async updateProposal(userId: string, proposalId: string, organizationId: string, updates: Partial<Proposal>): Promise<Proposal> {
        const supabase = createAdminClient();
        const dbUpdates: any = {};

        if (updates.status) dbUpdates.status = updates.status;
        if (updates.public_token) dbUpdates.public_token = updates.public_token;
        if (updates.allow_signature !== undefined) dbUpdates.allow_signature = updates.allow_signature;

        if (updates.sentAt) {
            dbUpdates.sent_at = updates.sentAt;
        }
        if (updates.viewedAt) {
            dbUpdates.viewed_at = updates.viewedAt;
        }
        if (updates.signedAt) {
            dbUpdates.signed_at = updates.signedAt;
        }

        const { data, error } = await supabase
            .from('proposals')
            .update(dbUpdates)
            .eq('id', proposalId)
            .eq('organization_id', organizationId)
            .select()
            .single();

        if (error) throw new Error('Não foi possível atualizar a proposta.');

        return {
            ...data,
            content: data.content_json ?? data.content,
            createdAt: data.created_at,
            updatedAt: data.updated_at,
            dealId: data.deal_id
        } as Proposal;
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
