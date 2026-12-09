import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auditQueryInputSchema } from '../src/contracts/audit-query';
import { createAuditApi } from '../src/api/audit';
import { handleSettingsApi } from '../src/api/settings';
import { createAuditQueryService } from '../src/services/AuditQueryService';
import type { Actor, ActorTransaction } from '../src/db/actor';

const ID = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const actor = (role: Actor['role']) => ({ userId: ID, organizationId: ORG, role }) as Actor;
const request = (op: string, args: unknown[]) => new Request('http://localhost/api/crm/audit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, args }),
});

describe('audit query strict contract', () => {
    it('defaults to 25 and caps the database page at 100', () => {
        expect(auditQueryInputSchema.parse({}).pageSize).toBe(25);
        expect(auditQueryInputSchema.parse({ pageSize: 100 }).pageSize).toBe(100);
    });
    it.each([{ pageSize: 101 }, { pageSize: 0 }, { pageSize: 1.5 }, { organizationId: ORG }, { organization_id: ORG },
        { userId: ID }, { role: 'admin' }, { from: 'invalid' }, { action: 'invalid action' },
        { from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' },
        { cursor: { id: ID, occurredAt: '2026-12-01T12:00:00Z', injected: true } }])('rejects unsafe filters %j', (input) => {
        expect(auditQueryInputSchema.safeParse(input).success).toBe(false);
    });
});

describe('audit service and RPC authorization', () => {
    const query = vi.fn().mockResolvedValue({ events: [], nextCursor: null });
    const options = vi.fn().mockResolvedValue({ people: [], actions: [] });
    const runWithActor = vi.fn(async (_actor: Actor, work: (tx: ActorTransaction) => Promise<unknown>) => work({} as ActorTransaction));
    const service = () => createAuditQueryService({ query, options, runWithActor: runWithActor as typeof import('../src/db/actor').withActor });
    beforeEach(() => { vi.clearAllMocks(); });

    it.each(['vendedor', 'operacoes'] as const)('returns CRM_FORBIDDEN for %s on every read operation', async (role) => {
        const api = createAuditApi({ requestActor: async () => actor(role), service: service() });
        for (const [op, args] of [['listEvents', [{}]], ['filterOptions', []]] as const) {
            const response = await api(request(op, [...args]));
            expect(response.status).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
        }
        expect(runWithActor).not.toHaveBeenCalled();
        expect(query).not.toHaveBeenCalled();
        expect(options).not.toHaveBeenCalled();
    });

    it('opens the actor transaction for admin reads and sends only validated filters to the repository', async () => {
        const admin = actor('admin');
        const api = createAuditApi({ requestActor: async () => admin, service: service() });
        const response = await api(request('listEvents', [{ actorId: ID, action: 'profile.updated' }]));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true, data: { events: [], nextCursor: null } });
        expect(runWithActor).toHaveBeenCalledWith(admin, expect.any(Function));
        expect(query).toHaveBeenCalledWith({}, { actorId: ID, action: 'profile.updated', pageSize: 25 });
    });

    it('rejects forged organization, excessive pages and extra arguments before resolving an actor', async () => {
        const requestActor = vi.fn(async () => actor('admin'));
        const api = createAuditApi({ requestActor, service: service() });
        for (const args of [[{ organizationId: ORG }], [{ pageSize: 101 }], [{}, 'extra']]) {
            const response = await api(request('listEvents', args));
            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });
        }
        expect(requestActor).not.toHaveBeenCalled();
    });

    it('fails closed on the default request actor until Story 4.2 connects the session', async () => {
        const api = createAuditApi({ service: service() });
        const response = await api(request('listEvents', [{}]));
        expect(response.status).toBe(401);
        expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_UNAUTHENTICATED' } });
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it.each(['getAuditLogs', 'createAuditLog'])('retires the raw legacy audit RPC %s', async (op) => {
        const response = await handleSettingsApi(request(op, []));
        expect(response.status).toBe(404);
        expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_NOT_FOUND' } });
    });
});
