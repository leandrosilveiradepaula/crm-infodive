import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { profiles } from '../../src/db/schema';
import { listAuditEvents } from '../../src/repositories/audit-events-repository';
import { updateProfile } from '../../src/repositories/profiles-repository';
import { createProfileSelfService } from '../../src/services/ProfileSelfService';
import { pgDsn, useFoundationDatabase } from './pg-harness';

describe.skipIf(!pgDsn)('profile self-service: own name, phone and theme only (migration 0041)', () => {
    const database = useFoundationDatabase();
    const org = randomUUID();
    let actorDb: ReturnType<typeof createActorDatabase>;
    let admin: Actor;
    let seller: Actor;
    let otherSeller: Actor;

    beforeAll(async () => {
        actorDb = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(async () => { await actorDb.close(); });
        const ops = database.rolePool('crm_ops');
        try {
            await ops.query(`INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Synthetic Organization', $2)`,
                [org, `self-profile-${org}`]);
            await ops.query(`INSERT INTO public.profiles (organization_id, name, email, role) VALUES
                ($1, 'Admin', 'self-admin@synthetic.invalid', 'admin'),
                ($1, 'Seller', 'self-seller@synthetic.invalid', 'vendedor'),
                ($1, 'Other Seller', 'self-other@synthetic.invalid', 'vendedor')`, [org]);
        } finally { await ops.end(); }
        const resolve = (email: string) => actorDb.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
        admin = await resolve('self-admin@synthetic.invalid');
        seller = await resolve('self-seller@synthetic.invalid');
        otherSeller = await resolve('self-other@synthetic.invalid');
    });

    it('lets a seller change own name, phone and theme, with one audit event per write', async () => {
        const service = createProfileSelfService({ runWithActor: actorDb.withActor });
        await expect(service.updateMyProfile(seller, { full_name: 'Seller Renamed', phone: '+55 11 90000-0000' }))
            .resolves.toEqual({ success: true });
        await expect(service.setThemePreference(seller, 'dark')).resolves.toEqual({ success: true });
        expect(await service.getThemePreference(seller)).toBe('dark');
        // audit_events_admin_read: só Admin lê a trilha. A escrita é do vendedor, na mesma transação.
        const events = await actorDb.withActor(admin, listAuditEvents);
        const ownEvents = events.filter((event) => event.entity_id === seller.userId);
        expect(ownEvents.filter((event) => event.action === 'profile.self_updated')).toHaveLength(1);
        expect(ownEvents.filter((event) => event.action === 'profile.theme_changed')).toHaveLength(1);
    });

    it.each([
        ['role', { role: 'admin' as const }],
        ['status', { status: 'archived' as const }],
        ['email', { email: 'changed@synthetic.invalid' }],
    ])('refuses a seller changing own %s', async (_field, change) => {
        await expect(actorDb.withActor(seller, (tx) => tx.update(profiles).set(change)
            .where(eq(profiles.id, seller.userId)))).rejects.toThrow();
    });

    it('does not show or change another profile to a seller', async () => {
        const changed = await actorDb.withActor(seller, (tx) => tx.update(profiles).set({ phone: 'invasão' })
            .where(eq(profiles.id, otherSeller.userId)).returning());
        expect(changed).toHaveLength(0);
    });

    it('keeps the admin path: an active admin can still change another profile role', async () => {
        const current = await actorDb.withActor(admin, (tx) => tx.select().from(profiles)
            .where(eq(profiles.id, otherSeller.userId)));
        const [row] = current;
        await actorDb.withActor(admin, (tx) => updateProfile(tx, otherSeller.userId, {
            name: row.name, email: row.email, role: 'operacoes', status: row.status,
        }));
        const [after] = await actorDb.withActor(admin, (tx) => tx.select().from(profiles)
            .where(eq(profiles.id, otherSeller.userId)));
        expect(after.role).toBe('operacoes');
    });
});
