import { observeApi, logOperationalError } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextResponse } from 'next/server';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { createAdminClient } from '@crm/back/lib/supabase/admin';
import { EditorProposalError, persistEditorDraft } from '@crm/back/lib/editor-proposal-draft';
import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { ProposalPdfDocument } from '@crm/back/pdf/ProposalPdfDocument';

async function handlePOST(request: Request) {
    let ctx;
    try { ctx = await requireSessionContext(); }
    catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }
    let saved: any;
    try {
        saved = await persistEditorDraft(ctx, await request.json());
        const admin = createAdminClient();
        const { data: settingData } = await admin.from('app_settings').select('value')
            .eq('organization_id', ctx.organizationId).eq('key', 'organization').maybeSingle();
        const theme = settingData?.value || {};
        const products = saved.products_json;
        const distributorIds = [...new Set<string>(products.map((p: any) => p.distributor_id).filter((id: unknown): id is string => typeof id === 'string' && id.length > 0))];
        let distributors: any[] = [];
        if (distributorIds.length) {
            const { data, error } = await admin.from('accounts').select('id, name, cnpj, payment_terms')
                .in('id', distributorIds).eq('organization_id', ctx.organizationId);
            if (error || !data) throw new Error('Não foi possível carregar os distribuidores.');
            distributors = data;
        }
        const content = saved.content_json;
        const element = React.createElement(ProposalPdfDocument, {
            dealTitle: saved.source_deal_title || saved.title, companyName: saved.company_name || 'Cliente',
            products, proposalNumber: String(saved.number), activeSections: content.activeSections,
            editableTexts: content.editableTexts, config: content.config, aiSummary: content.aiSummary,
            objectives: content.objectives, simplifiedProductNames: content.simplifiedProductNames,
            softwareHighlights: content.softwareHighlights, benefitTiles: content.benefitTiles,
            distributors, themePrimary: theme.primary_color || undefined, themeAccent: theme.secondary_color || undefined,
        });
        const pdfBuffer = await renderToBuffer(element as any);
        return new NextResponse(new Uint8Array(pdfBuffer), {
            status: 200, headers: { 'Content-Type': 'application/pdf',
                'Content-Disposition': 'attachment; filename="proposta-' + saved.number + '.pdf"',
                'X-Proposal-Id': saved.id, 'X-Proposal-Number': String(saved.number) },
        });
    } catch (error) {
        if (error instanceof EditorProposalError) return NextResponse.json({ error: error.message }, { status: error.status });
        logOperationalError('api.proposals.generate_pdf', error);
        return NextResponse.json(saved
            ? { error: 'O rascunho foi salvo, mas não foi possível gerar o PDF. Abra a proposta salva para tentar novamente.', proposalId: saved.id }
            : { error: 'Não foi possível gerar o PDF.' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    return runWithNextContext(() => observeApi('proposal.pdf.generate', () => handlePOST(request)), request);
}
