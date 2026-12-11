import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { createDeliveryApi } from '../src/api/delivery';
import { EMPTY_DELIVERY_CHECKLIST } from '../src/contracts/handover';
import { renderAcceptanceTerm } from '../src/services/AcceptanceTermService';

const pdfParse = createRequire(import.meta.url)('pdf-parse') as (bytes: Buffer) => Promise<{ text: string }>;
const orderId = '33333333-3333-4333-8333-333333333333';

describe('Acceptance term PDF on the server', () => {
    it('prints the project, the checklist, the delivered items and the signature lines', async () => {
        const bytes = await renderAcceptanceTerm({
            dealTitle: 'QAPROJETO', customerName: 'QACLIENTE', technicalLeadName: 'Responsável Sintético',
            items: [{ name: 'QASERVIDOR', quantity: 3 }],
            checklist: { ...EMPTY_DELIVERY_CHECKLIST, licenses_generated: true }, date: '15/06/2026',
        });
        const { text } = await pdfParse(bytes);
        for (const expected of [
            'Termo de Aceite de Entrega', 'Cliente: QACLIENTE', 'Projeto/Oportunidade: QAPROJETO', 'Data de Entrega: 15/06/2026',
            '[OK] Licenças Geradas', '[PENDENTE] Hardware Enviado / Entregue', '[PENDENTE] Documentação Técnica Enviada',
            'QASERVIDOR', 'Declaramos para os devidos fins', 'Assinatura do Cliente', 'Assinatura do Responsável Técnico', 'Responsável Sintético',
        ]) expect(text).toContain(expected);
    }, 30_000);

    it.each([
        ['createDeliveryChecklist', [orderId, {}]],
        ['issueAcceptanceTerm', [orderId, 1, { checklist: EMPTY_DELIVERY_CHECKLIST }]],
    ])('rejects invalid input to %s with CRM_VALIDATION', async (op, args) => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        try {
            const requestActor = vi.fn();
            const api = createDeliveryApi({ requestActor });
            const response = await api(new Request('http://localhost/api/crm/delivery', {
                method: 'POST', headers: { Origin: 'http://localhost' }, body: JSON.stringify({ op, args }),
            }));
            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });
            expect(requestActor).not.toHaveBeenCalled();
        } finally {
            vi.unstubAllEnvs();
        }
    });
});
