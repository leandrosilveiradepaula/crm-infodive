import { describe, expect, it } from 'vitest';
import commissionFixture from '../../test/fixtures/characterization/commission/commission-calculation.cases.json';
import { computePipelineMetrics } from '@/app/(dashboard)/pipeline/pipelineHelpers';
import type { Deal } from '@/types/deal';
import type { Profile } from '@/types/profile';

describe('Story 1.3 characterization — Pipeline projected/guaranteed commission (front)', () => {
    it('computes projected (weighted by probability) and guaranteed (won) commissions using logged-in user rules', () => {
        const loggedInProfile: Profile = {
            id: '11111111-1111-4111-8111-111111111111',
            full_name: 'Usuário Logado Sintético',
            avatar_url: null,
            commission_rules: commissionFixture.defaultRules,
        };

        const deals: Deal[] = [
            {
                id: 'd1000000-0000-4000-8000-000000000001',
                organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                title: 'Oportunidade Aberta Sintética',
                company: 'Conta Sintética',
                value: 20000,
                probability: 50,
                stage: 'proposal',
                owner: 'Outro Vendedor',
                owner_id: '22222222-2222-4222-8222-222222222222',
                tags: [],
                days_in_stage: 2,
                created_at: '2026-06-01T00:00:00.000Z',
                is_new_client: false,
                deal_products: [
                    {
                        id: 'p1',
                        organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                        deal_id: 'd1000000-0000-4000-8000-000000000001',
                        name: 'Hardware Sintético',
                        category: 'Hardware',
                        unit_price: 10000,
                        cost: 7000,
                        quantity: 2,
                        margin: 30,
                        pricing_model: 'one_time',
                    },
                ],
            },
            {
                id: 'd1000000-0000-4000-8000-000000000002',
                organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                title: 'Oportunidade Ganha Sintética',
                company: 'Conta Sintética',
                value: 10000,
                probability: 100,
                stage: 'won',
                owner: 'Outro Vendedor',
                owner_id: '22222222-2222-4222-8222-222222222222',
                tags: [],
                days_in_stage: 0,
                created_at: '2026-06-01T00:00:00.000Z',
                is_new_client: true,
                deal_products: [
                    {
                        id: 'p2',
                        organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                        deal_id: 'd1000000-0000-4000-8000-000000000002',
                        name: 'Hardware Novo Sintético',
                        category: 'Hardware',
                        unit_price: 10000,
                        cost: 7000,
                        quantity: 2,
                        margin: 30,
                        pricing_model: 'one_time',
                    },
                ],
            },
            {
                id: 'd1000000-0000-4000-8000-000000000003',
                organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                title: 'Oportunidade Perdida Sintética',
                company: 'Conta Sintética',
                value: 50000,
                probability: 0,
                stage: 'lost',
                owner: 'Outro Vendedor',
                owner_id: '22222222-2222-4222-8222-222222222222',
                tags: [],
                days_in_stage: 0,
                created_at: '2026-06-01T00:00:00.000Z',
                is_new_client: false,
                deal_products: [
                    {
                        id: 'p3',
                        organization_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                        deal_id: 'd1000000-0000-4000-8000-000000000003',
                        name: 'Hardware Perdido',
                        category: 'Hardware',
                        unit_price: 50000,
                        cost: 30000,
                        quantity: 1,
                        margin: 40,
                        pricing_model: 'one_time',
                    },
                ],
            },
        ];

        const metrics = computePipelineMetrics(deals, loggedInProfile);

        // Open deal commission = 379.2 * 50% = 189.6; Won deal commission = 568.8; Lost deal excluded
        expect(metrics.totalValue).toBe(20000);
        expect(metrics.weightedValue).toBe(10000);
        expect(metrics.count).toBe(1);
        expect(metrics.projected).toBeCloseTo(189.6, 8);
        expect(metrics.guaranteed).toBeCloseTo(568.8, 8);
    });
});
