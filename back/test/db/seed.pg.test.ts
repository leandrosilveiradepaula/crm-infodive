import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertSeedTarget, seedOrganization } from '../../db/seed/seed';
import { createActorDatabase } from '../../src/db/actor';
import { pgDsn, useFoundationDatabase } from './pg-harness';

describe('seed target safety', () => {
    it('only accepts crm_ops, and remote hosts only with explicit authorization', () => {
        expect(assertSeedTarget('postgres://crm_ops:x@localhost:5432/crm', {})).toContain('localhost');
        expect(() => assertSeedTarget('postgres://crm_app:x@localhost/crm', {})).toThrow('SEED_ROLE_INVALID');
        expect(() => assertSeedTarget('postgres://crm_ops:x@db.example.invalid/crm', {})).toThrow('SEED_REMOTE_NOT_AUTHORIZED');
        expect(assertSeedTarget('postgres://crm_ops:x@db.example.invalid/crm', { SEED_ALLOW_REMOTE: 'true' })).toContain('example.invalid');
        expect(() => assertSeedTarget(undefined, {})).toThrow('SEED_DATABASE_URL_MISSING');
    });
});

describe.skipIf(!pgDsn)('organization seed (Story 11.2)', () => {
    const database = useFoundationDatabase();
    let ops: Pool;
    const slug = `seed-${randomUUID().slice(0, 8)}`;
    const config = (users: { name: string; email: string; role: string }[], organizationSlug = slug) => ({
        organization: { name: 'Organização sintética', slug: organizationSlug }, users,
    });
    const team = [
        { name: 'Admin sintético', email: `Admin.${slug}@example.invalid`, role: 'admin' },
        { name: 'Vendedor sintético', email: `vendedor.${slug}@example.invalid`, role: 'vendedor' },
        { name: 'Operações sintético', email: `operacoes.${slug}@example.invalid`, role: 'operacoes' },
    ];
    const profileCount = async (email: string) =>
        Number((await ops.query('SELECT count(*) FROM profiles WHERE lower(email) = lower($1)', [email])).rows[0].count);

    beforeAll(() => { ops = database.rolePool('crm_ops'); });

    it('creates the organization and profiles without ms_oid, and a second run adds nothing', async () => {
        expect(await seedOrganization(ops, config(team))).toEqual({ organizationCreated: true, profilesCreated: 3, profilesExisting: 0 });
        expect(await seedOrganization(ops, config(team))).toEqual({ organizationCreated: false, profilesCreated: 0, profilesExisting: 3 });
        const { rows } = await ops.query(
            'SELECT p.email, p.role, p.ms_oid, p.auth_user_id FROM profiles p JOIN organizations o ON o.id = p.organization_id WHERE o.slug = $1 ORDER BY p.role', [slug]);
        expect(rows).toHaveLength(3);
        expect(rows.every((row) => row.ms_oid === null && row.auth_user_id === null)).toBe(true);
        expect(rows.map((row) => row.email)).toContain(`admin.${slug}@example.invalid`);
    });

    it('rejects invalid input before writing anything', async () => {
        const email = `novo.${slug}@example.invalid`;
        const admin = { name: 'Admin', email, role: 'admin' };
        await expect(seedOrganization(ops, config([admin, { name: 'X', email: `x.${slug}@example.invalid`, role: 'gerente' }], `${slug}-a`))).rejects.toThrow('SEED_INVALID');
        await expect(seedOrganization(ops, config([admin, { ...admin, email: email.toUpperCase() }], `${slug}-b`))).rejects.toThrow('SEED_INVALID');
        await expect(seedOrganization(ops, config([{ ...admin, role: 'vendedor' }], `${slug}-c`))).rejects.toThrow('SEED_INVALID');
        await expect(seedOrganization(ops, config([], `${slug}-d`))).rejects.toThrow('SEED_INVALID');
        expect(await profileCount(email)).toBe(0);
        const { rows } = await ops.query("SELECT 1 FROM organizations WHERE slug LIKE $1", [`${slug}-%`]);
        expect(rows).toHaveLength(0);
    });

    it('links the seeded profile to the Microsoft account on first login by e-mail', async () => {
        const app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        const actor = await app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email: team[1].email.toUpperCase() });
        expect(actor).toMatchObject({ role: 'vendedor' });
        const { rows } = await ops.query('SELECT ms_oid FROM profiles WHERE lower(email) = lower($1)', [team[1].email]);
        expect(rows[0].ms_oid).not.toBeNull();
    });
});
