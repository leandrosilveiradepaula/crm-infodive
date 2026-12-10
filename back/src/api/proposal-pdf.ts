import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import { toProposalProduct } from '../contracts/proposal-view';
import type { Actor } from '../db/actor';
import { logOperationalError } from '../lib/operational-telemetry';
import { requireRequestActor } from '../lib/request-actor';
import { ProposalPdfDocument } from '../pdf/ProposalPdfDocument';
import { getLogoBase64 } from '../pdf/pdfAssetsLoader';
import { createProposalService } from '../services/ProposalService';

const bodySchema = z.strictObject({ proposal_id: z.uuid(), version: z.number().int().positive().optional() });
/** react-pdf draws PNG and JPEG only. */
const PDF_LOGO_TYPES = ['image/png', 'image/jpeg'];

function failure(error: CrmApiError) {
    return Response.json({ ok: false, error: { code: error.code, message: error.message } }, { status: error.status });
}

export function createProposalPdfApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createProposalService> } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createProposalService();

    return async function handle(request: Request): Promise<Response> {
        try {
            const actor = await requestActor();
            const body = bodySchema.safeParse(await request.json().catch(() => null));
            if (!body.success) throw new CrmApiError('CRM_VALIDATION');
            const { document } = await service.get(actor, body.data.proposal_id, body.data.version);
            const { content, brand } = document;
            const element = React.createElement(ProposalPdfDocument, {
                dealTitle: document.deal_title, companyName: document.customer_name, proposalNumber: document.number,
                products: document.items.map(item => toProposalProduct(item, document.distributors)),
                activeSections: content.activeSections, editableTexts: content.editableTexts, config: content.config,
                aiSummary: content.aiSummary, objectives: content.objectives,
                simplifiedProductNames: content.simplifiedProductNames,
                softwareHighlights: content.softwareHighlights, benefitTiles: content.benefitTiles,
                distributors: document.distributors,
                brand: { name: brand.name, cnpj: brand.cnpj, logoSrc: await service.logoSource(actor, brand.logo_file_id, PDF_LOGO_TYPES) ?? getLogoBase64() },
                themePrimary: brand.primary_color ?? undefined, themeAccent: brand.secondary_color ?? undefined,
            });
            const buffer = await renderToBuffer(element as unknown as Parameters<typeof renderToBuffer>[0]);
            return new Response(new Uint8Array(buffer), { status: 200, headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="proposta-${document.number}-v${document.version}.pdf"`,
            } });
        } catch (error) {
            if (error instanceof CrmApiError) return failure(error);
            logOperationalError('api.proposals.pdf', error);
            return failure(new CrmApiError('CRM_INTERNAL', 'Não foi possível gerar o PDF.'));
        }
    };
}
export const handleProposalPdfApi = createProposalPdfApi();
