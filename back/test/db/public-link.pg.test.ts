import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RATE_LIMITS } from '../../src/contracts/request-protection';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createPublicLinkDatabase } from '../../src/db/public-link';
import { createOpportunitiesService } from '../../src/services/DealService';
import { createProposalService } from '../../src/services/ProposalService';
import { createPublicProposalService } from '../../src/services/PublicProposalService';
import { proposalContent } from '../fixtures/proposal';
import { pgDsn, useFoundationDatabase } from './pg-harness';

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

describe.skipIf(!pgDsn)('public proposal link as crm_public (Story 7.3)', () => {
    const database = useFoundationDatabase();
    let ops: Pool;
    let fixtures: Pool;
    let publicPool: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let publicDb: ReturnType<typeof createPublicLinkDatabase>;
    let service: ReturnType<typeof createProposalService>;
    let opportunities: ReturnType<typeof createOpportunitiesService>;
    let visitor: ReturnType<typeof createPublicProposalService>;
    let org: string;
    let admin: Actor;
    let seller: Actor;
    let otherSeller: Actor;
    let operations: Actor;

    async function seedActor(role: Actor['role']) {
        const id = randomUUID(); const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO profiles (id, organization_id, name, email, role) VALUES ($1,$2,'Synthetic seller',$3,$4)`, [id, org, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }
    async function draftProposal(company = 'Synthetic company', owner: Actor = seller) {
        const deal = await opportunities.create(owner, { title: 'Synthetic project', company });
        await opportunities.mutateItems(owner, deal.id, { action: 'add', revision: 1, item: {
            name: `Server of ${company}`, quantity: 2, pricing_model: 'one_time', is_optional: false, category: 'hardware', parent_id: null,
            distributor_id: null, is_bid: false, is_usd: false, present_in_usd: false, cost_cents: 100_000,
            usd_cost_cents: null, exchange_rate: null, margin_bps: 2000, explicit_price_cents: null,
        } });
        return service.save(owner, { mode: 'create', deal_id: deal.id, content: proposalContent() });
    }
    async function released(company?: string) {
        const draft = await draftProposal(company);
        return service.changeStatus(seller, draft.id, { status: 'sent', revision: 1, allow_signature: false });
    }
    const link = (id: string, delivery_forecast: string | null = null) => service.createLink(seller, id, { delivery_forecast });
    const proposalRow = async (id: string) => (await fixtures.query(`SELECT status, revision, viewed_at FROM proposals WHERE id=$1`, [id])).rows[0];
    const call = async (token: string) => (await publicPool.query(`SELECT public.read_proposal_link($1) AS result`, [token])).rows[0].result;

    beforeAll(async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        ops = database.rolePool('crm_ops'); fixtures = database.rolePool(); publicPool = database.rolePool('crm_public');
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        publicDb = createPublicLinkDatabase({ env: { DATABASE_URL_PUBLIC: database.roleDsn('crm_public') } });
        database.onCleanup(() => app.close());
        database.onCleanup(() => publicDb.close());
        org = randomUUID();
        await ops.query(`INSERT INTO organizations(id,name,slug,cnpj,primary_color) VALUES ($1,'Synthetic brand',$2,'00.000.000/0001-00','#112233')`, [org, org]);
        admin = await seedActor('admin'); seller = await seedActor('vendedor');
        otherSeller = await seedActor('vendedor'); operations = await seedActor('operacoes');
        service = createProposalService({ runWithActor: app.withActor });
        opportunities = createOpportunitiesService({ runWithActor: app.withActor });
        visitor = createPublicProposalService({ read: publicDb.readProposalLink });
    });
    afterAll(() => vi.unstubAllEnvs());

    it('creates a 30 day link, keeps only the hash of the token and audits it', async () => {
        const proposal = await released();
        const created = await link(proposal.id);
        expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
        const rows = (await fixtures.query(`SELECT *, expires_at - created_at AS life FROM proposal_links WHERE proposal_id=$1`, [proposal.id])).rows;
        expect(rows).toHaveLength(1);
        expect(rows[0].token_hash).toBe(hashOf(created.token));
        expect(rows[0].life).toMatchObject({ days: 30 });
        expect(JSON.stringify(rows)).not.toContain(created.token);
        const audits = (await fixtures.query(`SELECT * FROM audit_events WHERE entity_id=$1`, [proposal.id])).rows;
        expect(audits.map(row => row.action)).toContain('proposal.link_created');
        expect(JSON.stringify(audits)).not.toContain(created.token);
    });

    it('lets only the owner or an Admin create a link, and only for a released Proposal', async () => {
        const draft = await draftProposal();
        await expect(link(draft.id)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        const proposal = await released();
        await expect(service.createLink(otherSeller, proposal.id, { delivery_forecast: null })).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(service.createLink(operations, proposal.id, { delivery_forecast: null })).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service.createLink(admin, proposal.id, { delivery_forecast: null })).resolves.toHaveProperty('token');
        // The database refuses a link for a draft even without the service.
        await expect(app.withActor(seller, tx => tx.execute(sql`INSERT INTO proposal_links (proposal_id, version, token_hash)
            VALUES (${draft.id}, 1, ${hashOf('x')})`))).rejects.toMatchObject({ cause: { code: '42501' } });
        // Nor may the application choose the expiry.
        await expect(app.withActor(seller, tx => tx.execute(sql`INSERT INTO proposal_links (proposal_id, version, token_hash, expires_at)
            VALUES (${proposal.id}, 1, ${hashOf('y')}, now() + interval '10 years')`))).rejects.toMatchObject({ cause: { code: '42501' } });
    });

    it('answers the released version without cost, margin, catalog IDs or other records', async () => {
        const proposal = await released('Visible Company');
        await released('Hidden Company');
        const { token } = await link(proposal.id, '2027-03-01');
        const answer = await visitor.read(token);
        expect(answer).toMatchObject({
            number: proposal.number, version: 1, status: 'viewed', customer_name: 'Visible Company', total_cents: 250_000,
            delivery_forecast: '2027-03-01', owner: { name: 'Synthetic seller' }, brand: { name: 'Synthetic brand' },
        });
        expect(answer.items).toEqual([expect.objectContaining({ name: 'Server of Visible Company', unit_price_cents: 125_000 })]);
        const body = JSON.stringify([answer, await call(token)]);
        expect(body).not.toMatch(/cost|margin/i);
        expect(JSON.stringify(answer)).not.toMatch(/product_id|is_bid|deal_id|organization_id|revision/);
        expect(body).not.toContain('Hidden Company');
        expect(body).not.toContain(org);
    });

    it('marks the first access as viewed once, without changing the revision', async () => {
        const proposal = await released();
        const { token } = await link(proposal.id);
        await visitor.read(token);
        const first = await proposalRow(proposal.id);
        expect(first).toMatchObject({ status: 'viewed', revision: proposal.revision });
        await visitor.read(token);
        expect(await proposalRow(proposal.id)).toEqual(first);
        const audits = (await fixtures.query(`SELECT actor_id, after FROM audit_events WHERE entity_id=$1 AND action='proposal.viewed'`, [proposal.id])).rows;
        expect(audits).toEqual([{ actor_id: seller.userId, after: { status: 'viewed', via: 'public_link' } }]);
    });

    it('answers the same way for an unknown, expired or superseded link', async () => {
        const unknown = 'A'.repeat(43);
        await expect(visitor.read(unknown)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });

        const expiring = await released();
        const expired = await link(expiring.id);
        await ops.query(`UPDATE proposal_links SET expires_at = now() - interval '1 second' WHERE proposal_id=$1`, [expiring.id]);
        await expect(visitor.read(expired.token)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        expect((await proposalRow(expiring.id)).status).toBe('sent');

        const replaced = await released();
        const old = await link(replaced.id);
        await service.save(seller, { mode: 'new_version', proposal_id: replaced.id, revision: replaced.revision, content: proposalContent('Second') });
        await expect(visitor.read(old.token)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });

        const refused = await released();
        const closed = await link(refused.id);
        await service.changeStatus(seller, refused.id, { status: 'rejected', revision: refused.revision });
        await expect(visitor.read(closed.token)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
    });

    it('writes no counter for a token that no link has', async () => {
        const unknown = 'B'.repeat(43);
        const counters = async () => (await fixtures.query(`SELECT count(*)::int AS total FROM rate_limit_counters`)).rows[0].total;
        const before = await counters();
        expect(await call(unknown)).toEqual({ outcome: 'not_found' });
        expect(await counters()).toBe(before);
    });

    it('answers 429 after the hourly limit of one token, without touching other tokens', async () => {
        const proposal = await released();
        const busy = await link(proposal.id);
        const quiet = await link(proposal.id);
        for (let access = 0; access < RATE_LIMITS.proposal_link.limit; access += 1) {
            expect((await call(busy.token)).outcome).toBe('ok');
        }
        expect((await call(busy.token)).outcome).toBe('rate_limited');
        await expect(visitor.read(busy.token)).rejects.toMatchObject({ code: 'CRM_RATE_LIMITED', status: 429 });
        expect((await call(quiet.token)).outcome).toBe('ok');
        // The SQL window is the one declared in code (AD-13).
        const counter = (await fixtures.query(`SELECT extract(epoch FROM expires_at - window_start)::int AS retention,
            extract(epoch FROM window_start)::bigint % $2 AS offset_in_window, request_count FROM rate_limit_counters
            WHERE scope='proposal_link' AND key_hash=$1`, [hashOf(busy.token), RATE_LIMITS.proposal_link.windowSeconds])).rows[0];
        expect(counter).toEqual({ retention: 86_400, offset_in_window: '0', request_count: RATE_LIMITS.proposal_link.limit + 1 });
    });

    it('gives crm_public nothing but the function', async () => {
        for (const table of ['proposal_links', 'proposals', 'proposal_versions', 'deals', 'profiles', 'stored_files', 'audit_events', 'rate_limit_counters']) {
            await expect(publicPool.query(`SELECT * FROM public.${table}`)).rejects.toMatchObject({ code: '42501' });
        }
        const grants = (await fixtures.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND has_function_privilege('crm_public', p.oid, 'EXECUTE')
            ORDER BY p.proname`)).rows;
        expect(grants).toEqual([{ proname: 'read_proposal_link' }, { proname: 'sign_proposal_link' }]);
        for (const role of ['crm_app', 'crm_ops', 'crm_backup'] as const) {
            await expect(database.rolePool(role).query(`SELECT public.read_proposal_link($1)`, ['A'.repeat(43)]))
                .rejects.toMatchObject({ code: '42501' });
        }
    });

    it('opens the owner policies only to the owner, and only for the rows of that link', async () => {
        const mine = await released('Mine');
        const other = await released('Other');
        const { token } = await link(mine.id);
        await link(other.id);
        const reachable = async (role: 'crm_migrator' | 'crm_app', hash: string) => {
            const client = await database.rolePool(role, 1).connect();
            try {
                await client.query('BEGIN');
                await client.query(`SELECT set_config('app.public_link_hash', $1, true)`, [hash]);
                const ids = async (query: string) => (await client.query(query)).rows.map(row => row.id);
                return {
                    links: await ids('SELECT proposal_id AS id FROM proposal_links'),
                    proposals: await ids('SELECT id FROM proposals'),
                    versions: await ids('SELECT proposal_id AS id FROM proposal_versions'),
                    deals: await ids('SELECT id FROM deals'),
                    // The only write: sent -> viewed, and only on the Proposal of the link.
                    writable: await ids(`UPDATE proposals SET status = 'viewed' WHERE status = 'sent' RETURNING id`),
                };
            } finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        const nothing = { links: [], proposals: [], versions: [], deals: [], writable: [] };
        // The app role gains nothing by setting the hash itself.
        expect(await reachable('crm_app', hashOf(token))).toEqual(nothing);
        expect(await reachable('crm_migrator', '')).toEqual(nothing);
        expect(await reachable('crm_migrator', hashOf('another token'))).toEqual(nothing);
        expect(await reachable('crm_migrator', hashOf(token)))
            .toEqual({ links: [mine.id], proposals: [mine.id], versions: [mine.id], deals: [mine.deal_id], writable: [mine.id] });
        // crm_public may set the setting, but still has no table access.
        const client = await publicPool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`SELECT set_config('app.public_link_hash', $1, true)`, [hashOf(token)]);
            await expect(client.query('SELECT * FROM proposals')).rejects.toMatchObject({ code: '42501' });
        } finally {
            await client.query('ROLLBACK');
            client.release();
        }
    });
});
