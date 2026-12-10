import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCommissionRulesApi } from '../src/api/commission-rules';
import { commissionRuleCreateSchema, commissionRuleUpdateSchema } from '../src/contracts/commission-rules';
import type { Actor, ActorTransaction } from '../src/db/actor';
import { createCommissionRulesService } from '../src/services/CommissionRulesService';

const ID = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const actor = (role: Actor['role']) => ({ userId: ID, organizationId: ORG, role }) as Actor;
const fields = { seller_id: ID, category: 'hardware', account_classification: 'base', rate_bps: 800 };
const operations = [ ['listRules', [{}]], ['createRule', [fields]], ['updateRule', [ID, { rate_bps: 900, revision: 0 }]], ['deleteRule', [ID, 0]] ] as const;
const request = (op: string, args: unknown[]) => new Request('http://localhost/api/crm/commission-rules', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' }, body: JSON.stringify({ op, args }),
});

describe('strict commission rule contract and permission matrix', () => {
    const runWithActor = vi.fn(async (_actor: Actor, _work: (tx: ActorTransaction) => Promise<unknown>): Promise<never> => {
        void _actor; void _work;
        throw new Error('Unauthorized request reached the database');
    });
    beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('SITE_URL', 'http://localhost'); });
    afterEach(() => { vi.unstubAllEnvs(); });

    it.each(['vendedor', 'operacoes'] as const)('denies every rule operation to %s before opening a transaction', async (role) => {
        const api = createCommissionRulesApi({ requestActor: async () => actor(role), service: createCommissionRulesService({ runWithActor }) });
        for (const [op, args] of operations) {
            const response = await api(request(op, [...args]));
            expect(response.status).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
        }
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it.each([{ organization_id: ORG }, { user_id: ID }, { role: 'admin' }, { rate_bps: 8.5 },
        { rate_bps: -1 }, { rate_bps: 10_001 }, { category: 'unknown' }, { account_classification: 'account-id' }])
        ('rejects forged and invalid create fields %j', (extra) => {
            expect(commissionRuleCreateSchema.safeParse({ ...fields, ...extra }).success).toBe(false);
        });

    it('rejects reassignment and stale-revision shapes before resolving the request actor', async () => {
        const requestActor = vi.fn(async () => actor('admin'));
        const api = createCommissionRulesApi({ requestActor });
        for (const fields of [{ rate_bps: 800, seller_id: ID, revision: 0 }, { rate_bps: 800, revision: -1 }]) {
            expect(commissionRuleUpdateSchema.safeParse(fields).success).toBe(false);
            const response = await api(request('updateRule', [ID, fields]));
            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });
        }
        expect(requestActor).not.toHaveBeenCalled();
    });
});
