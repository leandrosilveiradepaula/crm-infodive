import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createAuditQueryService } from '../../src/services/AuditQueryService';
import { createAuditApi } from '../../src/api/audit';
import type { AuditCursor } from '../../src/contracts/audit-query';
import { pgDsn, useFoundationDatabase } from './pg-harness';

describe.skipIf(!pgDsn)('audit query pagination, filters and tenant isolation (Story 4.6)', () => {
    const database = useFoundationDatabase();
    const orgA = randomUUID(); const orgB = randomUUID();
    let ops: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let adminA: Actor; let adminB: Actor; let seller: Actor; let operations: Actor;
    let service: ReturnType<typeof createAuditQueryService>;
    const fixtureIds: string[] = [];
    const period = { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' };

    async function seedActor(organizationId: string, role: Actor['role'], name: string) {
        const id = randomUUID(); const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO public.profiles (id, organization_id, name, email, role)
            VALUES ($1, $2, $3, $4, $5)`, [id, organizationId, name, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }

    beforeAll(async () => {
        ops = database.rolePool('crm_ops');
        await ops.query(`INSERT INTO public.organizations (id, name, slug) VALUES
            ($1, 'Synthetic A', $2), ($3, 'Synthetic B', $4)`, [orgA, orgA, orgB, orgB]);
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        adminA = await seedActor(orgA, 'admin', 'Admin sintético A');
        adminB = await seedActor(orgB, 'admin', 'Admin sintético B');
        seller = await seedActor(orgA, 'vendedor', 'Vendedor sintético');
        operations = await seedActor(orgA, 'operacoes', 'Operações sintéticas');
        service = createAuditQueryService({ runWithActor: app.withActor });
        const fixtures = database.rolePool();
        for (const [index, timestamp] of ['2026-12-01T12:00:00.000999Z', '2026-12-01T12:00:00.000998Z',
            '2026-12-01T12:00:00.000998Z', '2026-12-01T12:00:00.000997Z', '2026-12-01T11:00:00Z'].entries()) {
            const id = randomUUID(); fixtureIds.push(id);
            await fixtures.query(`INSERT INTO public.audit_events (id, organization_id, actor_id, action, entity, entity_id,
                "before", "after", occurred_at) VALUES ($1, $2, $3, $4, 'profiles', $5, $6, $6, $7)`,
            [id, orgA, index === 4 ? seller.userId : adminA.userId, index === 4 ? 'profile.updated' : 'profile.created',
                seller.userId, JSON.stringify({ email: 'hidden@example.invalid', private_note: 'conteúdo restrito sintético' }), timestamp]);
        }
        await fixtures.query(`INSERT INTO public.audit_events (organization_id, actor_id, action, entity, entity_id, occurred_at)
            VALUES ($1, $2, 'other_org.action', 'profiles', $2, '2026-12-01T12:00:00Z')`, [orgB, adminB.userId]);
    });

    it('paginates in stable order without loss or duplicates across microsecond boundaries and ties', async () => {
        const ids: string[] = []; let cursor: AuditCursor | undefined;
        do {
            const page = await service.list(adminA, { ...period, pageSize: 1, cursor });
            expect(page.events).toHaveLength(1);
            ids.push(page.events[0].id);
            cursor = page.nextCursor ?? undefined;
            if (ids.length > fixtureIds.length) throw new Error('Synthetic pagination did not advance');
        } while (cursor);
        expect(new Set(ids).size).toBe(fixtureIds.length);
        expect([...ids].sort()).toEqual([...fixtureIds].sort());
        expect(ids[0]).toBe(fixtureIds[0]);
        expect(ids.slice(1, 3)).toEqual([fixtureIds[1], fixtureIds[2]].sort().reverse());
    });

    it('filters inclusive period, actor and exact action together in the database', async () => {
        const page = await service.list(adminA, { from: '2026-12-01T11:00:00Z', to: '2026-12-01T11:00:00Z',
            actorId: seller.userId, action: 'profile.updated' });
        expect(page.events.map((row) => row.id)).toEqual([fixtureIds[4]]);
        expect(page.nextCursor).toBeNull();
        expect((await service.list(adminA, { ...period, action: 'profile.updated', actorId: adminA.userId })).events).toEqual([]);
    });

    it('does not expose other-organization rows, people or action options to an admin', async () => {
        const page = await service.list(adminA, period);
        expect(page.events).toHaveLength(5);
        expect((await service.list(adminA, { ...period, actorId: adminB.userId })).events).toEqual([]);
        const filters = await service.filters(adminA);
        expect(filters.people.map((person) => person.id)).not.toContain(adminB.userId);
        expect(filters.actions).not.toContain('other_org.action');
        const other = await service.list(adminB, period);
        expect(other.events.map((row) => row.action)).toEqual(['other_org.action']);
    });

    it('returns only approved metadata, even when stored snapshots contain private data', async () => {
        const page = await service.list(adminA, period);
        expect(Object.keys(page.events[0]).sort()).toEqual(['id', 'actorId', 'actorName', 'occurredAt', 'action', 'entity', 'entityId'].sort());
        expect(JSON.stringify(page)).not.toContain('hidden@example.invalid');
        expect(JSON.stringify(page)).not.toContain('conteúdo restrito sintético');
        expect(Object.keys((await service.filters(adminA)).people[0]).sort()).toEqual(['id', 'name']);
    });

    it.each(['vendedor', 'operacoes'] as const)('rejects %s through the real service and RPC envelope', async (role) => {
        const actor = role === 'vendedor' ? seller : operations;
        const api = createAuditApi({ requestActor: async () => actor, service });
        for (const [op, args] of [['listEvents', [period]], ['filterOptions', []]] as const) {
            const response = await api(new Request('http://localhost/api/crm/audit', { method: 'POST',
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, args }) }));
            expect(response.status).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
        }
    });
});
