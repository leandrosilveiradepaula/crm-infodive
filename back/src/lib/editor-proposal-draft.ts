import { createAdminClient } from './supabase/admin';
import type { AuthorizedSessionContext } from './auth-server';
import type { EditableTexts, EditorConfig, ObjectiveItem, SectionId } from '../contracts/proposal-editor';

export class EditorProposalError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
}

export interface PersistedProposalDraft {
    id: string;
    number: string | number;
    title: string;
    status: 'draft';
    deal_id: string;
    organization_id: string;
    source_deal_title?: string;
    company_name?: string;
    products_json: Array<Record<string, unknown>>;
    content_json: {
        activeSections: SectionId[];
        editableTexts: EditableTexts;
        config: EditorConfig;
        aiSummary?: string;
        objectives?: ObjectiveItem[];
        simplifiedProductNames?: Record<string, string>;
        softwareHighlights?: Array<{ title: string; value: string }>;
        benefitTiles?: Array<{ value: string; label: string }>;
        [key: string]: unknown;
    };
    [key: string]: unknown;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function object(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}
export async function persistEditorDraft(ctx: AuthorizedSessionContext, body: unknown): Promise<PersistedProposalDraft> {
    if (!object(body) || typeof body.dealId !== 'string' || !UUID.test(body.dealId)
        || !Array.isArray(body.activeSections) || body.activeSections.length > 30
        || body.activeSections.some((x: unknown) => typeof x !== 'string' || x.length > 100)
        || !object(body.editableTexts) || !object(body.config) || typeof body.config.template !== 'string'
        || body.config.template.length > 100 || JSON.stringify(body).length > 1000000) {
        throw new EditorProposalError('Dados da proposta inválidos.', 400);
    }
    const { dealId, activeSections, editableTexts, config, aiSummary, objectives,
        simplifiedProductNames, softwareHighlights, benefitTiles } = body;
    const content = { activeSections, editableTexts, config, aiSummary, objectives, simplifiedProductNames, softwareHighlights, benefitTiles };
    const { data, error } = await createAdminClient().rpc('crm_create_proposal_draft', {
        p_org: ctx.organizationId, p_actor: ctx.userId, p_deal: dealId, p_editor: true,
        p_payload: { title: editableTexts.proposalTitle || undefined, content_json: content, template_id: config.template },
    });
    if (error?.code === '42501') throw new EditorProposalError('Oportunidade indisponível ou acesso negado.', 404);
    if (error || typeof data?.id !== 'string' || !data.id || !data.number || data.status !== 'draft' || data.deal_id !== dealId
        || data.organization_id !== ctx.organizationId || !Array.isArray(data.products_json) || !object(data.content_json)) {
        throw new EditorProposalError('Gravação da proposta não confirmada.', 500);
    }
    return data as PersistedProposalDraft;
}
