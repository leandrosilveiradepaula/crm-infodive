import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSellerGoalsApi } from '../src/api/seller-goals';
import { sellerGoalCreateSchema, sellerGoalUpdateSchema } from '../src/contracts/seller-goals';
import type { Actor, ActorTransaction } from '../src/db/actor';
import { centsToNumeric, numericToCents } from '../src/repositories/money';
import { createSellerGoalsService } from '../src/services/SellerGoalsService';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '33333333-3333-4333-8333-333333333333';
const ORG = '22222222-2222-4222-8222-222222222222';
const actor = (role: Actor['role']) => ({ userId: ID, organizationId: ORG, role }) as Actor;
const fields = { seller_id: ID, year: 2027, period: 'quarter', period_number: 2, currency: 'BRL', target_cents: 150_000 };
const writes = [
    ['createGoal', [fields]], ['updateGoal', [ID, { target_cents: 1, revision: 0 }]], ['deleteGoal', [ID, 0]],
] as const;
const request = (op: string, args: unknown[], origin = 'http://localhost') => new Request('http://localhost/api/crm/seller-goals', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ op, args }),
});

describe('seller goals contract and permission matrix (Story 9.5)', () => {
    const runWithActor = vi.fn(async (_actor: Actor, _work: (tx: ActorTransaction) => Promise<unknown>): Promise<never> => {
        void _actor; void _work;
        throw new Error('Unauthorized request reached the database');
    });
    const apiFor = (role: Actor['role']) => createSellerGoalsApi({
        requestActor: async () => actor(role), service: createSellerGoalsService({ runWithActor }),
    });
    beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('SITE_URL', 'http://localhost'); });
    afterEach(() => { vi.unstubAllEnvs(); });

    it.each([
        ['operacoes', [['listGoals', [{}]], ['getGoalsSummary', [{ year: 2027, currency: 'BRL' }]], ['listSellers', []], ...writes]],
        ['vendedor', [['listSellers', []], ['listGoals', [{ seller_id: OTHER }]], ...writes]],
    ] as const)('denies %s before opening a transaction', async (role, operations) => {
        const api = apiFor(role);
        for (const [op, args] of operations) {
            const response = await api(request(op, [...args]));
            expect(response.status, op).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
        }
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it.each([
        { organization_id: ORG }, { revision: 3 }, { currency: 'EUR' }, { target_cents: -1 }, { target_cents: 10.5 },
        { target_cents: 100_000_000_000_000 }, { period: 'week' }, { period: 'month', period_number: 13 },
        { period: 'quarter', period_number: 5 }, { period: 'year', period_number: 2 }, { period_number: 0 },
    ])('rejects forged or invalid create fields %j', (extra) => {
        expect(sellerGoalCreateSchema.safeParse({ ...fields, ...extra }).success).toBe(false);
    });

    it('only lets an update change the target of the revision that was read', () => {
        expect(sellerGoalUpdateSchema.safeParse({ target_cents: 0, revision: 0 }).success).toBe(true);
        expect(sellerGoalUpdateSchema.safeParse({ target_cents: 0 }).success).toBe(false);
        expect(sellerGoalUpdateSchema.safeParse({ target_cents: 0, revision: 0, seller_id: OTHER }).success).toBe(false);
    });

    it('refuses writes from another origin', async () => {
        const response = await apiFor('admin')(request('createGoal', [fields], 'https://evil.example.invalid'));
        expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN_ORIGIN' } });
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it('turns a duplicated Seller, period and currency into a conflict the user can read', async () => {
        const duplicate = vi.fn(async (): Promise<never> => { throw Object.assign(new Error('duplicate'), { cause: { code: '23505' } }); });
        const service = createSellerGoalsService({ runWithActor: duplicate });
        await expect(service.create(actor('admin'), fields)).rejects.toMatchObject({
            code: 'CRM_CONFLICT', message: 'Já existe uma meta para este Vendedor, período e moeda.',
        });
    });
});

describe('cents and numeric(14,2) conversion (AD-3)', () => {
    it.each([[0, '0.00'], [5, '0.05'], [150_000, '1500.00'], [-1, '-0.01'], [99_999_999_999_999, '999999999999.99']])
        ('converts %i cents to %s and back', (cents, numeric) => {
            expect(centsToNumeric(cents)).toBe(numeric);
            expect(numericToCents(numeric)).toBe(cents);
        });

    it('refuses fractions of a cent and values that are not numbers', () => {
        expect(() => centsToNumeric(1.5)).toThrow(RangeError);
        expect(() => numericToCents('1.005')).toThrow(RangeError);
        expect(() => numericToCents('NaN')).toThrow(RangeError);
    });
});
