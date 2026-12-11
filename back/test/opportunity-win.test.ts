import { describe, expect, it, vi } from 'vitest';
import { createPipelineApi } from '../src/api/pipeline';
import type { Actor, ActorTransaction } from '../src/db/actor';
import { canTransitionOpportunity } from '../src/domain/opportunity';
import { buildClosingOrders, missingClosingRequirements } from '../src/domain/opportunity-closing';
import { createOpportunitiesService } from '../src/services/DealService';
import fixture from '../../test/fixtures/characterization/closing/deal-closing-cases.json';

const ID = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const actor = (role: Actor['role']) => ({ userId: ID, organizationId: ORG, role }) as Actor;
/** Any database access would throw: these cases must be refused before it. */
const noDatabase = {} as ActorTransaction;

describe('closing orders (Story 6.5)', () => {
    // Same expectations the Story 1.2 characterization froze for crm_close_deal_atomic.
    it.each(fixture.cases)('keeps the characterized orders for $id', testCase => {
        const orders = buildClosingOrders(testCase.products.map(product => ({
            distributor_id: product.distributor_key,
            quantity: product.quantity,
            unit_price_cents: Math.round(product.unit_price * 100),
        })), testCase.billingType as 'direct' | 'indirect');
        const summary = orders.map(order => ({
            distributorKey: order.distributor_id, billingEntity: order.billing_entity,
            status: 'pedido_gerado', totalValue: order.total_cents / 100, itemCount: order.items.length,
        }));
        const byDistributor = (a: { distributorKey: string | null }, b: { distributorKey: string | null }) =>
            (a.distributorKey ?? '').localeCompare(b.distributorKey ?? '');
        expect(summary.sort(byDistributor)).toEqual([...testCase.expectedOrders].sort(byDistributor));
    });

    it('refuses a total above the stored limit', () => {
        expect(() => buildClosingOrders([{ distributor_id: null, quantity: 100_000, unit_price_cents: 99_999_999_999 }], 'direct'))
            .toThrow('excede o limite');
    });

    it.each(['email_confirmacao', 'ordem_compra', 'proposta_assinada'])('accepts %s as closing evidence', category => {
        const evidence = { entity_type: 'deal', entity_id: ID, status: 'active', category };
        expect(missingClosingRequirements(ID, evidence, 1)).toEqual([]);
    });

    it.each([
        null,
        { entity_type: 'deal', entity_id: ID, status: 'pending', category: 'ordem_compra' },
        { entity_type: 'deal', entity_id: ID, status: 'deleted', category: 'ordem_compra' },
        { entity_type: 'deal', entity_id: ID, status: 'active', category: 'outro' },
        { entity_type: 'deal', entity_id: ORG, status: 'active', category: 'ordem_compra' },
        { entity_type: 'account', entity_id: ID, status: 'active', category: 'ordem_compra' },
    ])('says the evidence is missing for %o', evidence => {
        expect(missingClosingRequirements(ID, evidence, 1)).toEqual([expect.stringContaining('Evidência de fechamento')]);
    });

    it('accepts a Proposal of the Opportunity signed by the public link', () => {
        const proposal = { deal_id: ID, status: 'signed', signed_source: 'public_link' };
        expect(missingClosingRequirements(ID, null, 1, proposal)).toEqual([]);
    });

    it.each([
        { deal_id: ORG, status: 'signed', signed_source: 'public_link' },
        { deal_id: ID, status: 'signed', signed_source: 'manual' },
        { deal_id: ID, status: 'viewed', signed_source: null },
    ])('says the evidence is missing for the Proposal %o', proposal => {
        expect(missingClosingRequirements(ID, null, 1, proposal)).toEqual([expect.stringContaining('Evidência de fechamento')]);
    });

    it('lists everything that is missing', () => {
        expect(missingClosingRequirements(ID, null, 0)).toHaveLength(2);
    });

    it.each(['qualification', 'proposal', 'negotiation'] as const)('lets an open opportunity in %s be won', stage => {
        expect(canTransitionOpportunity(stage, 'won')).toBe(true);
    });

    it.each(['won', 'lost'] as const)('never wins from %s', stage => {
        expect(canTransitionOpportunity(stage, 'won')).toBe(false);
    });
});

describe('winning an opportunity: validation and permission', () => {
    const service = createOpportunitiesService();

    it('refuses Operations', async () => {
        await expect(service.win(actor('operacoes'), noDatabase, ID, { revision: 1, billing_type: 'direct' }))
            .rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
    });

    it.each([
        { revision: 1 },
        { revision: 1, billing_type: 'reseller' },
        { revision: 1, billing_type: 'direct', total_cents: 1 },
    ])('refuses invalid or server-owned fields: %o', async input => {
        await expect(service.win(actor('vendedor'), noDatabase, ID, input)).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
    });

    it('requires an Idempotency-Key at the API, before any transaction', async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        try {
            const runWithActor = vi.fn();
            const response = await createPipelineApi({ requestActor: async () => actor('vendedor'), runWithActor })(
                new Request('http://localhost/api/crm/pipeline', {
                    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
                    body: JSON.stringify({ op: 'winOpportunity', args: [ID, { revision: 1, billing_type: 'direct' }] }),
                }));
            expect(response.status).toBe(400);
            expect(runWithActor).not.toHaveBeenCalled();
        } finally {
            vi.unstubAllEnvs();
        }
    });
});
