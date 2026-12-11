import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { createDeliveryApi } from '../src/api/delivery';
import { DEFAULT_DELIVERY_STEPS, EMPTY_DELIVERY_CHECKLIST } from '../src/contracts/handover';
import { buildDeliverySteps, presentDeliveryTemplates } from '../src/domain/delivery';
import { renderAcceptanceTerm } from '../src/services/AcceptanceTermService';

const pdfParse = createRequire(import.meta.url)('pdf-parse') as (bytes: Buffer) => Promise<{ text: string }>;
const orderId = '33333333-3333-4333-8333-333333333333';

describe('Acceptance term PDF on the server', () => {
    it('prints the project, the checklist, the delivered items and the signature lines', async () => {
        const bytes = await renderAcceptanceTerm({
            dealTitle: 'QAPROJETO', customerName: 'QACLIENTE', technicalLeadName: 'Responsável Sintético',
            items: [{ name: 'QASERVIDOR', quantity: 3 }],
            checklist: { ...EMPTY_DELIVERY_CHECKLIST, licenses_generated: true, step_6: false },
            steps: [...DEFAULT_DELIVERY_STEPS, { key: 'step_6', label: 'Validar treinamento' }], date: '15/06/2026',
        });
        const { text } = await pdfParse(bytes);
        for (const expected of [
            'Termo de Aceite de Entrega', 'Cliente: QACLIENTE', 'Projeto/Oportunidade: QAPROJETO', 'Data de Entrega: 15/06/2026',
            '[OK] Licenças Geradas', '[PENDENTE] Hardware Enviado / Entregue', '[PENDENTE] Documentação Técnica Enviada',
            '[PENDENTE] Validar treinamento', 'QASERVIDOR', 'Declaramos para os devidos fins', 'Assinatura do Cliente', 'Assinatura do Responsável Técnico', 'Responsável Sintético',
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


describe('delivery checklist steps', () => {
    it('uses the original five steps when no templates are configured', () => {
        expect(buildDeliverySteps([null, 'Licenciamento', 'Serviço'], presentDeliveryTemplates([]))).toEqual(DEFAULT_DELIVERY_STEPS);
    });

    it('combines only present sale types and keeps a single copy of each label', () => {
        const templates = presentDeliveryTemplates([
            { sale_type: 'hardware', labels: ['Conferir entrega', 'Registrar série'], revision: 1 },
            { sale_type: 'software', labels: ['conferir entrega', 'Liberar licença'], revision: 1 },
            { sale_type: 'services', labels: ['Validar treinamento'], revision: 1 },
        ]);
        expect(buildDeliverySteps(['Licenciamento', null, 'Software'], templates).map(step => step.label))
            .toEqual(['Conferir entrega', 'Registrar série', 'Liberar licença']);
        expect(buildDeliverySteps(['Serviços'], templates).map(step => step.label)).toEqual(['Validar treinamento']);
    });
});
