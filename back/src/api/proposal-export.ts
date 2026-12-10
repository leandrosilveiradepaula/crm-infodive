import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import { PROPOSAL_EXPORT_FORMATS, type ProposalExportFormat } from '../contracts/proposal-document';
import { renderProposalDocx } from '../exports/proposal-docx';
import { toProposalExportData, type ProposalExportData } from '../exports/proposal-export-data';
import { renderProposalPptx } from '../exports/proposal-pptx';
import { requireRequestActor } from '../lib/request-actor';
import type { Actor } from '../db/actor';
import { ProposalPdfDocument } from '../pdf/ProposalPdfDocument';
import { getLogoBase64 } from '../pdf/pdfAssetsLoader';
import { createProposalService } from '../services/ProposalService';
import { fileResponse, handleFileRequest } from './file-response';

const bodySchema = z.strictObject({
    proposal_id: z.uuid(), version: z.number().int().positive().optional(), format: z.enum(PROPOSAL_EXPORT_FORMATS),
});
/** react-pdf, Word and PowerPoint all draw PNG and JPEG. */
const LOGO_TYPES = ['image/png', 'image/jpeg'];

const FORMATS: Record<ProposalExportFormat, { contentType: string; render: (data: ProposalExportData) => Promise<Buffer> }> = {
    pdf: {
        contentType: 'application/pdf',
        render: data => renderToBuffer(React.createElement(ProposalPdfDocument, data) as unknown as Parameters<typeof renderToBuffer>[0]),
    },
    docx: { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', render: renderProposalDocx },
    pptx: { contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', render: renderProposalPptx },
};

export function createProposalExportApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createProposalService> } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createProposalService();

    return (request: Request): Promise<Response> => handleFileRequest('api.proposals.export', async () => {
        const actor = await requestActor();
        const body = bodySchema.safeParse(await request.json().catch(() => null));
        if (!body.success) throw new CrmApiError('CRM_VALIDATION');
        const { document } = await service.get(actor, body.data.proposal_id, body.data.version);
        const logo = await service.logoSource(actor, document.brand.logo_file_id, LOGO_TYPES) ?? getLogoBase64();
        const format = FORMATS[body.data.format];
        return fileResponse(await format.render(toProposalExportData(document, logo)), format.contentType,
            `proposta-${document.number}-v${document.version}.${body.data.format}`);
    });
}
export const handleProposalExportApi = createProposalExportApi();
