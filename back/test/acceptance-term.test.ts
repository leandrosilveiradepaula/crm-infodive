import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { createAcceptanceTermApi } from '../src/api/acceptance-term';
import { CrmApiError } from '../src/contracts/api-rpc';
import type { Actor } from '../src/db/actor';
import type { createAcceptanceTermService } from '../src/services/AcceptanceTermService';

const pdfParse = createRequire(import.meta.url)('pdf-parse') as (bytes: Buffer) => Promise<{ text: string }>;
const actor = { userId: 'user', organizationId: 'org', role: 'operacoes' } as unknown as Actor;
const dealId = '33333333-3333-4333-8333-333333333333';
const checklist = {
    licenses_generated: true, hardware_shipped: false, access_credentials_created: false,
    onboarding_scheduled: false, documentation_sent: false,
};
const request = (body: unknown) => new Request('http://localhost/api/delivery/acceptance-term', { method: 'POST', body: JSON.stringify(body) });

function api(load: () => Promise<unknown>) {
    const service = { load: vi.fn(load) };
    return { service, handle: createAcceptanceTermApi({
        requestActor: async () => actor, service: service as unknown as ReturnType<typeof createAcceptanceTermService>,
        now: () => new Date('2026-06-15T12:00:00Z'),
    }) };
}

describe('Acceptance term PDF on the server (Story 7.2)', () => {
    it('prints the project, the checklist, the delivered items and the signature lines', async () => {
        const { service, handle } = api(async () => ({
            dealTitle: 'QAPROJETO', customerName: 'QACLIENTE', technicalLeadName: 'qa@example.invalid',
            items: [{ name: 'QASERVIDOR', quantity: 3 }],
        }));
        const response = await handle(request({ deal_id: dealId, checklist }));
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('application/pdf');
        expect(response.headers.get('content-disposition')).toContain('termo_aceite_qaprojeto.pdf');
        const text = (await pdfParse(Buffer.from(await response.arrayBuffer()))).text;
        for (const expected of [
            'Termo de Aceite de Entrega', 'Cliente: QACLIENTE', 'Projeto/Oportunidade: QAPROJETO', 'Data de Entrega: 15/06/2026',
            '[OK] Licenças Geradas', '[PENDENTE] Hardware Enviado / Entregue', '[PENDENTE] Documentação Técnica Enviada',
            'QASERVIDOR', 'Declaramos para os devidos fins', 'Assinatura do Cliente', 'Assinatura do Responsável Técnico', 'qa@example.invalid',
        ]) expect(text).toContain(expected);
        expect(service.load).toHaveBeenCalledWith(actor, dealId);
    }, 30_000);

    it('refuses items sent by the client and passes the permission error through', async () => {
        const refused = api(async () => { throw new CrmApiError('CRM_NOT_FOUND'); });
        expect((await refused.handle(request({ deal_id: dealId, checklist, items: [] }))).status).toBe(400);
        expect(refused.service.load).not.toHaveBeenCalled();
        expect((await refused.handle(request({ deal_id: dealId, checklist }))).status).toBe(404);
    });
});
