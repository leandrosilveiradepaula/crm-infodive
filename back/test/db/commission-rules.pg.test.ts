import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Pool, PoolClient } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { canAccessPermission } from '../../src/domain/permission-matrix';
import { createCommissionRulesService } from '../../src/services/CommissionRulesService';
import { pgDsn, useFoundationDatabase } from './pg-harness';
import { assertDatabaseSchemaCompliance } from './schema-guards';

describe.skipIf(!pgDsn)('commission rules, RLS and transactional audit (Story 9.1)', () => {
    const database = useFoundationDatabase();
    const orgA = randomUUID(); const orgB = randomUUID();
    let ops: Pool; let admin: Pool; let rawApp: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let service: ReturnType<typeof createCommissionRulesService>;
    let adminA: Actor; let adminB: Actor; let sellerA: Actor; let sellerB: Actor; let operationsA: Actor;
    const fields = (seller = sellerA) => ({ seller_id: seller.userId, category: 'hardware' as const,
        account_classification: 'base' as const, rate_bps: 800 });

    async function seedActor(org: string, role: Actor['role']) {
        const id = randomUUID(); const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO public.profiles (id, organization_id, name, email, role)
            VALUES ($1, $2, 'Synthetic Commission Actor', $3, $4)`, [id, org, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }

    async function withSettings<T>(actor: Actor | null, work: (client: PoolClient) => Promise<T>, pool = rawApp) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`SELECT set_config('app.organization_id', $1, true), set_config('app.user_id', $2, true)`,
                [actor?.organizationId ?? '', actor?.userId ?? '']);
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK'); throw error;
        } finally { client.release(); }
    }

    beforeAll(async () => {
        ops = database.rolePool('crm_ops'); admin = database.rolePool(); rawApp = database.rolePool('crm_app');
        await ops.query(`INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Synthetic A', $2), ($3, 'Synthetic B', $4)`, [orgA, orgA, orgB, orgB]);
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(app.close);
        adminA = await seedActor(orgA, 'admin'); adminB = await seedActor(orgB, 'admin');
        sellerA = await seedActor(orgA, 'vendedor'); sellerB = await seedActor(orgB, 'vendedor');
        operationsA = await seedActor(orgA, 'operacoes');
        service = createCommissionRulesService({ runWithActor: app.withActor });
    });

    it('passes the Story 3.6 catalog guards with FORCE RLS and minimal grants', async () => {
        await expect(assertDatabaseSchemaCompliance(admin)).resolves.toBeUndefined();
        const result = await admin.query(`SELECT relrowsecurity, relforcerowsecurity, pg_get_userbyid(relowner) AS owner
            FROM pg_class WHERE oid = 'public.commission_rules'::regclass`);
        expect(result.rows).toEqual([{ relrowsecurity: true, relforcerowsecurity: true, owner: 'crm_migrator' }]);
        await expect(rawApp.query('TRUNCATE public.commission_rules')).rejects.toMatchObject({ code: '42501' });
        await expect(withSettings(adminA, (client) => client.query(`INSERT INTO public.commission_rules
            (organization_id, seller_id, category, account_classification, rate_bps) VALUES ($1, $2, 'software', 'base', 800)`, [orgA, sellerA.userId])))
            .rejects.toMatchObject({ code: '42501' });
        for (const role of ['crm_public', 'crm_backup'] as const) {
            const pool = database.rolePool(role);
            await expect(pool.query(`INSERT INTO public.commission_rules (seller_id, category, account_classification, rate_bps)
                VALUES ($1, 'software', 'base', 800)`, [sellerA.userId])).rejects.toMatchObject({ code: '42501' });
        }
    });

    it('creates, edits and deletes rules with snapshots and actor in the same transaction', async () => {
        const created = await service.create(adminA, fields());
        expect(await service.list(adminA, { seller_id: sellerA.userId })).toContainEqual(created);
        const updated = await service.update(adminA, created.id, { rate_bps: 1200, revision: created.revision });
        expect(updated).toMatchObject({ rate_bps: 1200, revision: 1 });
        await expect(service.update(adminA, created.id, { rate_bps: 900, revision: 0 })).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        await service.delete(adminA, created.id, 1);
        const events = await ops.query(`SELECT action, actor_id, organization_id, "before", "after" FROM public.audit_events
            WHERE entity_id = $1 ORDER BY occurred_at, id`, [created.id]);
        expect(events.rows).toEqual([
            { action: 'commission_rule.created', actor_id: adminA.userId, organization_id: orgA, before: null, after: created },
            { action: 'commission_rule.updated', actor_id: adminA.userId, organization_id: orgA, before: created, after: updated },
            { action: 'commission_rule.deleted', actor_id: adminA.userId, organization_id: orgA, before: updated, after: null },
        ]);
        expect(await service.list(adminA, {})).not.toContainEqual(updated);
    });

    it('rolls the rule and its event back together when the use case fails', async () => {
        let id: string | undefined;
        const failing = createCommissionRulesService({ runWithActor: (actor, work) => app.withActor(actor, async (tx) => {
            const result = await work(tx);
            const rows = await tx.execute<{ id: string }>(sql`SELECT id FROM public.commission_rules WHERE category = 'services'`);
            id = rows.rows[0]?.id;
            void result;
            throw new Error('Synthetic use-case failure');
        }) });
        await expect(failing.create(adminA, { ...fields(), category: 'services' })).rejects.toThrow('Synthetic use-case failure');
        expect(id).toBeDefined();
        expect((await ops.query('SELECT id FROM public.commission_rules WHERE id = $1', [id])).rows).toEqual([]);
        expect((await ops.query('SELECT id FROM public.audit_events WHERE entity_id = $1', [id])).rows).toEqual([]);
    });

    it('does not commit a changed rate if the audit insertion fails', async () => {
        const created = await service.create(adminA, fields());
        await admin.query(`CREATE FUNCTION public.reject_commission_audit_fixture() RETURNS trigger
            LANGUAGE plpgsql AS $$ BEGIN
                IF NEW.action = 'commission_rule.updated' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF;
                RETURN NEW;
            END $$;
            CREATE TRIGGER reject_commission_audit_fixture BEFORE INSERT ON public.audit_events
                FOR EACH ROW EXECUTE FUNCTION public.reject_commission_audit_fixture()`);
        try {
            await expect(service.update(adminA, created.id, { rate_bps: 1200, revision: 0 })).rejects.toThrow();
            expect(await service.list(adminA, {})).toContainEqual(created);
            const events = await ops.query('SELECT action FROM public.audit_events WHERE entity_id = $1', [created.id]);
            expect(events.rows).toEqual([{ action: 'commission_rule.created' }]);
        } finally {
            await admin.query(`DROP TRIGGER reject_commission_audit_fixture ON public.audit_events;
                DROP FUNCTION public.reject_commission_audit_fixture()`);
            await service.delete(adminA, created.id, 0);
        }
    });

    it('rejects an invalid beneficiary, duplicate key and fractional or out-of-range DB rate', async () => {
        for (const seller_id of [sellerB.userId, adminA.userId, randomUUID()]) {
            await expect(service.create(adminA, { ...fields(), seller_id })).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        }
        const created = await service.create(adminA, { ...fields(), category: 'software' });
        await expect(service.create(adminA, { ...fields(), category: 'software' })).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        for (const rate of [-1, 10_001]) {
            await expect(withSettings(adminA, (client) => client.query('UPDATE public.commission_rules SET rate_bps = $1 WHERE id = $2', [rate, created.id])))
                .rejects.toMatchObject({ code: '23514' });
        }
        await expect(withSettings(adminA, (client) => client.query(`UPDATE public.commission_rules SET rate_bps = '800.5' WHERE id = $1`, [created.id])))
            .rejects.toMatchObject({ code: '22P02' });
        await service.delete(adminA, created.id, 0);
    });

    it('isolates organizations on list, update, delete and seller references', async () => {
        const created = await service.create(adminA, fields());
        const foreign = await service.create(adminB, fields(sellerB));
        expect(await service.list(adminA, {})).not.toContainEqual(foreign);
        expect(await service.list(adminB, {})).toEqual([foreign]);
        await expect(service.update(adminB, created.id, { rate_bps: 900, revision: 0 })).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(service.delete(adminB, created.id, 0)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(withSettings(adminA, (client) => client.query(`INSERT INTO public.commission_rules
            (seller_id, category, account_classification, rate_bps) VALUES ($1, 'services', 'new', 800)`, [sellerB.userId])))
            .rejects.toMatchObject({ code: '42501' });
        await service.delete(adminA, created.id, 0); await service.delete(adminB, foreign.id, 0);
    });

    it('keeps RLS and service operations aligned with commission_rules:* for every role', async () => {
        const created = await service.create(adminA, fields());
        for (const actor of [adminA, sellerA, operationsA]) {
            // Story 9.2: the database also lets the beneficiary and Operations read a rate to calculate with it.
            const rows = await withSettings(actor, (client) => client.query('SELECT id FROM public.commission_rules'));
            expect(rows.rows.some((row) => row.id === created.id)).toBe(true);
            const canEdit = canAccessPermission(actor, 'commission_rules:edit', { organizationId: orgA });
            const edit = await withSettings(actor, (client) => client.query('UPDATE public.commission_rules SET rate_bps = 900 WHERE id = $1 RETURNING id', [created.id]));
            expect(edit.rowCount === 1).toBe(canEdit);
            if (actor.role === 'admin') continue;
            for (const action of [() => service.list(actor, {}), () => service.create(actor, { ...fields(), category: 'software' }),
                () => service.update(actor, created.id, { rate_bps: 900, revision: 0 }), () => service.delete(actor, created.id, 0)]) {
                await expect(action()).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
            }
            await expect(withSettings(actor, (client) => client.query(`INSERT INTO public.commission_rules
                (seller_id, category, account_classification, rate_bps) VALUES ($1, 'software', 'base', 800)`, [sellerA.userId])))
                .rejects.toMatchObject({ code: '42501' });
            const deleted = await withSettings(actor, (client) => client.query('DELETE FROM public.commission_rules WHERE id = $1 RETURNING id', [created.id]));
            expect(deleted.rowCount).toBe(0);
        }
        expect((await rawApp.query('SELECT id FROM public.commission_rules')).rows).toEqual([]);
        await service.delete(adminA, created.id, 0);
    });

    it('requires actor context even if the caller bypasses RLS', async () => {
        const created = await service.create(adminA, { ...fields(), category: 'services' });
        for (const query of [
            { text: 'UPDATE public.commission_rules SET rate_bps = 900 WHERE id = $1', values: [created.id] },
            { text: 'DELETE FROM public.commission_rules WHERE id = $1', values: [created.id] },
            { text: `INSERT INTO public.commission_rules (organization_id, seller_id, category, account_classification, rate_bps)
                VALUES ($1, $2, 'services', 'new', 800)`, values: [orgA, sellerA.userId] },
        ]) {
            await expect(withSettings(null, (client) => client.query(query), admin))
                .rejects.toMatchObject({ code: '42501', message: 'CRM_ACTOR_CONTEXT_REQUIRED' });
        }
        await service.delete(adminA, created.id, 0);
    });
});
