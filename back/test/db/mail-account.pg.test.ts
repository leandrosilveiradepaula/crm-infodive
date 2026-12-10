import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMailApi } from '../../src/api/mail';
import { createActorDatabase, type Actor, type ActorIdentity } from '../../src/db/actor';
import { createMailConnectionService } from '../../src/services/MailConnectionService';
import { createMailService } from '../../src/services/MailService';
import { pgDsn, useFoundationDatabase } from './pg-harness';

const TENANT_ID = '11111111-2222-4333-8444-555555555555';
const ENV = {
    BETTER_AUTH_SECRET: 'synthetic-better-auth-secret-for-pg-tests-32-chars',
    BETTER_AUTH_URL: 'https://crm.example.invalid',
    MS_TENANT_ID: TENANT_ID,
    MS_CLIENT_ID: 'synthetic-ms-client-id',
    MS_CLIENT_SECRET: 'synthetic-ms-client-secret',
};

describe.skipIf(!pgDsn)('mail tokens in auth.account (PostgreSQL, Story 10.4)', () => {
    const database = useFoundationDatabase();
    let ops: Pool;
    let fixtures: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let service: ReturnType<typeof createMailConnectionService>;
    let org: string;

    interface Person { actor: Actor; authUserId: string; oid: string; }
    let ana: Person;
    let bia: Person;

    async function seedPerson(): Promise<Person> {
        const profileId = randomUUID();
        const email = `${profileId}@example.invalid`;
        const identity: ActorIdentity = { authUserId: randomUUID(), msOid: randomUUID(), email };
        await ops.query(
            `INSERT INTO public.profiles (id, organization_id, name, email, role) VALUES ($1, $2, 'Pessoa', $3, 'vendedor')`,
            [profileId, org, email],
        );
        await ops.query(`INSERT INTO auth."user" (id, name, email) VALUES ($1, 'Pessoa', $2)`, [identity.authUserId, email]);
        await ops.query(
            `INSERT INTO auth.account (id, account_id, provider_id, user_id) VALUES ($1, $2, 'microsoft', $3)`,
            [randomUUID(), identity.msOid, identity.authUserId],
        );
        return { actor: await app.resolveActor(identity), authUserId: identity.authUserId, oid: identity.msOid };
    }

    function stubMicrosoft(person: Person, accessToken = 'synthetic-access-token') {
        const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
        vi.stubGlobal('fetch', vi.fn(async () => Response.json({
            access_token: accessToken,
            refresh_token: 'synthetic-refresh-token',
            id_token: `${part({ alg: 'RS256' })}.${part({ tid: TENANT_ID, oid: person.oid, name: 'Pessoa' })}.sig`,
            expires_in: 3600,
            scope: 'Mail.Read Mail.Send',
        })));
    }

    async function connect(person: Person, accessToken?: string) {
        stubMicrosoft(person, accessToken);
        const started = await service.startConnection(person.actor);
        const state = new URL(started.url).searchParams.get('state')!;
        await service.completeConnection(person.actor, { intent: started.intent, state, code: 'synthetic-code' });
    }

    const accountsOf = async (person: Person) => (await fixtures.query(
        `SELECT provider_id, access_token, refresh_token FROM auth.account WHERE user_id = $1 ORDER BY provider_id`,
        [person.authUserId],
    )).rows;

    beforeAll(async () => {
        ops = database.rolePool('crm_ops');
        fixtures = database.rolePool();
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        org = randomUUID();
        await ops.query(`INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Synthetic mail org', $2)`, [org, org]);
        ana = await seedPerson();
        bia = await seedPerson();
        service = createMailConnectionService({ env: ENV, runWithActor: app.withActor });
    });

    beforeEach(async () => {
        await ops.query(`DELETE FROM auth.account WHERE provider_id = 'microsoft-mail'`);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    it('stores encrypted tokens in a row of its own, audited, without touching the login account', async () => {
        await connect(ana);

        const rows = await accountsOf(ana);
        expect(rows.map((row) => row.provider_id)).toEqual(['microsoft', 'microsoft-mail']);
        expect(rows[0].access_token).toBeNull();
        expect(rows[1].access_token).not.toContain('synthetic-access-token');
        expect(rows[1].refresh_token).not.toContain('synthetic-refresh-token');
        await expect(service.getAccess(ana.actor)).resolves.toMatchObject({ accessToken: 'synthetic-access-token' });
        const audit = await fixtures.query(
            `SELECT action FROM public.audit_events WHERE entity_id = $1 AND action = 'mail.connected'`, [ana.actor.userId],
        );
        expect(audit.rows.length).toBeGreaterThan(0);
    });

    it('keeps one connection per user when reconnecting', async () => {
        await connect(ana);
        await connect(ana, 'second-access-token');

        expect((await accountsOf(ana)).filter((row) => row.provider_id === 'microsoft-mail')).toHaveLength(1);
        await expect(service.getAccess(ana.actor)).resolves.toMatchObject({ accessToken: 'second-access-token' });
    });

    it('never reads, renews or deletes the connection of another user', async () => {
        await connect(ana);

        await expect(service.getStatus(bia.actor)).resolves.toEqual({ connected: false, account: null });
        await service.disconnect(bia.actor);
        expect(await accountsOf(ana)).toHaveLength(2);
    });

    it('sends once per Idempotency-Key on a single database connection, without storing content', async () => {
        await connect(ana);
        vi.stubEnv('SITE_URL', ENV.BETTER_AUTH_URL);
        vi.stubEnv('CRM_REQUEST_HASH_SECRET', 'synthetic-request-hash-secret-for-pg-tests-32-chars');
        // One connection: the send would hang if it asked for a second one inside its transaction.
        const single = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') }, maxConnections: 1 });
        database.onCleanup(() => single.close());
        const sender = await single.resolveActor({ authUserId: ana.authUserId, msOid: ana.oid, email: null });
        const connection = createMailConnectionService({ env: ENV, runWithActor: single.withActor });
        const api = createMailApi({
            requestActor: async () => sender, connection,
            mailbox: createMailService({ connection }), withActor: single.withActor,
        });
        const send = (key: string) => api(new Request(`${ENV.BETTER_AUTH_URL}/api/crm/mail`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: ENV.BETTER_AUTH_URL, 'Idempotency-Key': key },
            body: JSON.stringify({
                op: 'sendMessage',
                args: [{ to: 'destino@example.invalid', subject: 'Assunto reservado', body: 'Corpo reservado' }],
            }),
        }));
        const sentEvents = async () => (await fixtures.query(
            `SELECT * FROM public.audit_events WHERE entity_id = $1 AND action = 'mail.sent'`, [ana.actor.userId],
        )).rows;

        const graph = vi.fn(async () => new Response(null, { status: 202 }));
        vi.stubGlobal('fetch', graph);
        expect((await send('pg-send-1')).status).toBe(200);
        expect((await send('pg-send-1')).status).toBe(200);
        expect(graph).toHaveBeenCalledTimes(1);
        expect(await sentEvents()).toHaveLength(1);

        const failing = vi.fn(async () => new Response(null, { status: 500 }));
        vi.stubGlobal('fetch', failing);
        expect((await send('pg-send-2')).status).toBe(409);
        expect((await send('pg-send-2')).status).toBe(409);
        expect(failing).toHaveBeenCalledTimes(1);
        expect(await sentEvents()).toHaveLength(1);

        const stored = await fixtures.query(`SELECT * FROM public.idempotency_keys WHERE operation = 'mail.sendMessage'`);
        expect(stored.rows).toHaveLength(2);
        expect(JSON.stringify([stored.rows, await sentEvents()])).not.toMatch(/reservado|destino@/);
    });

    it('renews in place and disconnect deletes only the mail token', async () => {
        await connect(ana);
        stubMicrosoft(ana, 'renewed-access-token');
        await expect(service.getAccess(ana.actor, { forceRefresh: true }))
            .resolves.toMatchObject({ accessToken: 'renewed-access-token' });

        await service.disconnect(ana.actor);

        expect((await accountsOf(ana)).map((row) => row.provider_id)).toEqual(['microsoft']);
        await expect(service.getStatus(ana.actor)).resolves.toEqual({ connected: false, account: null });
    });
});
