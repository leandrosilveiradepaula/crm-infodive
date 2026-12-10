import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { acceptanceTermRequestSchema } from '../contracts/acceptance-term';
import { CrmApiError } from '../contracts/api-rpc';
import type { Actor } from '../db/actor';
import { requireRequestActor } from '../lib/request-actor';
import { AcceptanceTermDocument } from '../pdf/AcceptanceTermDocument';
import { createAcceptanceTermService } from '../services/AcceptanceTermService';
import { fileResponse, handleFileRequest } from './file-response';

const fileSlug = (title: string) =>
    title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_');

export function createAcceptanceTermApi(deps: {
    requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createAcceptanceTermService>; now?: () => Date;
} = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createAcceptanceTermService();
    const clock = deps.now ?? (() => new Date());

    return (request: Request): Promise<Response> => handleFileRequest('api.delivery.acceptance_term', async () => {
        const actor = await requestActor();
        const body = acceptanceTermRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) throw new CrmApiError('CRM_VALIDATION');
        const sources = await service.load(actor, body.data.deal_id);
        const element = React.createElement(AcceptanceTermDocument, {
            ...sources, checklist: body.data.checklist,
            date: clock().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
        });
        const bytes = await renderToBuffer(element as unknown as Parameters<typeof renderToBuffer>[0]);
        return fileResponse(bytes, 'application/pdf', `termo_aceite_${fileSlug(sources.dealTitle)}.pdf`);
    });
}
export const handleAcceptanceTermApi = createAcceptanceTermApi();
