import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createPublicLinkDatabase } from '../../src/db/public-link';
import { createOpportunitiesService } from '../../src/services/DealService';
import { createProposalService } from '../../src/services/ProposalService';
import { createPublicProposalService } from '../../src/services/PublicProposalService';
import { proposalContent } from '../fixtures/proposal';
import { signatureInput, SIGNATURE_PNG } from '../fixtures/signature';
import { pgDsn, useFoundationDatabase } from './pg-harness';

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const origin = { ip: '203.0.113.10', userAgent: 'Synthetic browser' };

describe.skipIf(!pgDsn)('signature by the public link (Story 7.4)', () => {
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
    let seller: Actor;
    let otherSeller: Actor;

    async function seedActor(role: Actor['role']) {
        const id = randomUUID(); const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO profiles (id, organization_id, name, email, role) VALUES ($1,$2,'Synthetic seller',$3,$4)`, [id, org, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }
    async function released(allow_signature = true) {
        const deal = await opportunities.create(seller, { title: 'Synthetic project', company: 'Synthetic company' });
        await opportunities.mutateItems(seller, deal.id, { action: 'add', revision: 1, item: {
            name: 'Synthetic server', quantity: 1, pricing_model: 'one_time', is_optional: false, category: 'hardware', parent_id: null,
            distributor_id: null, is_bid: false, is_usd: false, present_in_usd: false, cost_cents: 100_000,
            usd_cost_cents: null, exchange_rate: null, margin_bps: 2000, explicit_price_cents: null,
        } });
        const draft = await service.save(seller, { mode: 'create', deal_id: deal.id, content: proposalContent() });
        const sent = await service.changeStatus(seller, draft.id, { status: 'sent', revision: 1, allow_signature });
        const { token } = await service.createLink(seller, sent.id, { delivery_forecast: null });
        return { ...sent, token };
    }
    const sign = (token: string, changes: object = {}) => visitor.sign(token, { ...signatureInput(), ...changes }, origin);
    const proposalRow = async (id: string) => (await fixtures.query(
        `SELECT status, signed_source, signed_at, accepted_by, allow_signature, revision FROM proposals WHERE id=$1`, [id])).rows[0];
    const signatures = async (id: string) => (await fixtures.query(`SELECT * FROM proposal_signatures WHERE proposal_id=$1`, [id])).rows;
    const call = async (token: string, signature: object, image: Buffer) => (await publicPool.query(
        `SELECT public.sign_proposal_link($1, $2::jsonb, $3) AS result`, [token, JSON.stringify(signature), image])).rows[0].result;
    const rawSignature = { signer_name: 'Synthetic signer', signer_email: 'signer@example.invalid', signature_type: 'draw', content_type: 'image/png' };

    beforeAll(async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        ops = database.rolePool('crm_ops'); fixtures = database.rolePool(); publicPool = database.rolePool('crm_public');
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        publicDb = createPublicLinkDatabase({ env: { DATABASE_URL_PUBLIC: database.roleDsn('crm_public') } });
        database.onCleanup(() => app.close());
        database.onCleanup(() => publicDb.close());
        org = randomUUID();
        await ops.query(`INSERT INTO organizations(id,name,slug) VALUES ($1,'Synthetic signatures',$2)`, [org, org]);
        seller = await seedActor('vendedor');
        otherSeller = await seedActor('vendedor');
        service = createProposalService({ runWithActor: app.withActor });
        opportunities = createOpportunitiesService({ runWithActor: app.withActor });
        visitor = createPublicProposalService({ read: publicDb.readProposalLink, sign: publicDb.signProposalLink });
    });
    afterAll(() => vi.unstubAllEnvs());

    it('records who signed, the origin and the document hash, and audits it without personal data', async () => {
        const proposal = await released();
        const receipt = await sign(proposal.token);
        expect(receipt).toMatchObject({ replayed: false, document_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
        expect(JSON.stringify(receipt)).not.toMatch(/signer|example\.invalid|203\.0\.113|Synthetic/);
        expect(await proposalRow(proposal.id)).toMatchObject({
            status: 'signed', signed_source: 'public_link', accepted_by: null, allow_signature: false, revision: proposal.revision + 1,
        });
        const [signature] = await signatures(proposal.id);
        expect(signature).toMatchObject({
            version: 1, signer_name: 'Synthetic signer', signer_email: 'signer@example.invalid', signer_company: 'Synthetic company',
            signer_title: 'Director', signer_ip: '203.0.113.10', user_agent: 'Synthetic browser', signature_type: 'draw',
            signature_content_type: 'image/png', document_hash: receipt.document_hash,
        });
        expect(signature.signature_image.equals(SIGNATURE_PNG)).toBe(true);
        const audits = (await fixtures.query(`SELECT actor_id, before, after FROM audit_events WHERE entity_id=$1 AND action='proposal.signed'`, [proposal.id])).rows;
        expect(audits).toEqual([{ actor_id: seller.userId, before: { status: 'sent' },
            after: { status: 'signed', signed_source: 'public_link', via: 'public_link' } }]);

        const detail = await service.get(seller, proposal.id);
        expect(detail.signer).toMatchObject({ name: 'Synthetic signer', email: 'signer@example.invalid' });
        const page = await visitor.read(proposal.token);
        expect(page).toMatchObject({ status: 'signed', allow_signature: false });
        expect(JSON.stringify(page)).not.toMatch(/signer@example\.invalid|203\.0\.113|Synthetic browser/);
        await expect(service.get(otherSeller, proposal.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
    });

    it('does not duplicate a signature, even when two arrive at once', async () => {
        const proposal = await released();
        const [first, second] = await Promise.all([sign(proposal.token), sign(proposal.token)]);
        expect([first.replayed, second.replayed].sort()).toEqual([false, true]);
        const third = await sign(proposal.token, { signer_name: 'Another signer' });
        expect(third).toMatchObject({ replayed: true, document_hash: first.document_hash });
        expect((await signatures(proposal.id)).map(row => row.signer_name)).toEqual(['Synthetic signer']);
    });

    it('answers 429 after 5 attempts in an hour, without touching the access limit', async () => {
        const proposal = await released(false);
        for (let attempt = 0; attempt < 5; attempt += 1) {
            await expect(sign(proposal.token)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        }
        await expect(sign(proposal.token)).rejects.toMatchObject({ code: 'CRM_RATE_LIMITED', status: 429 });
        await expect(visitor.read(proposal.token)).resolves.toHaveProperty('number');
    });

    it('signs only when the Seller allowed it', async () => {
        const proposal = await released(false);
        await expect(sign(proposal.token)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        expect(await proposalRow(proposal.id)).toMatchObject({ status: 'sent' });
        expect(await signatures(proposal.id)).toEqual([]);
    });

    it('answers CRM_CONFLICT after a rejection or a new version', async () => {
        const refused = await released();
        await service.changeStatus(seller, refused.id, { status: 'rejected', revision: refused.revision });
        await expect(sign(refused.token)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });

        const replaced = await released();
        await service.save(seller, { mode: 'new_version', proposal_id: replaced.id, revision: replaced.revision, content: proposalContent('Second') });
        await expect(sign(replaced.token)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        expect(await signatures(replaced.id)).toEqual([]);
    });

    it('lets only one of a concurrent rejection and signature win', async () => {
        const proposal = await released();
        const client = await ops.connect();
        let attempt: Promise<unknown>;
        try {
            await client.query('BEGIN');
            await client.query(`UPDATE proposals SET status='rejected', revision=revision+1 WHERE id=$1`, [proposal.id]);
            // Blocks on the row until the rejection commits.
            attempt = sign(proposal.token).catch((error: unknown) => error);
            await vi.waitFor(async () => expect((await fixtures.query(
                `SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%sign_proposal_link%' AND pid <> pg_backend_pid()`)).rowCount).toBeGreaterThan(0));
            await client.query('COMMIT');
        } finally {
            client.release();
        }
        expect(await attempt).toMatchObject({ code: 'CRM_CONFLICT' });
        expect(await signatures(proposal.id)).toEqual([]);

        const signed = await released();
        await sign(signed.token);
        await expect(service.changeStatus(seller, signed.id, { status: 'rejected', revision: signed.revision }))
            .rejects.toMatchObject({ code: 'CRM_CONFLICT' });
    });

    it('answers an unknown or expired link as unavailable, writing no counter for an unknown one', async () => {
        const unknown = 'C'.repeat(43);
        await expect(sign(unknown)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        expect((await fixtures.query(`SELECT 1 FROM rate_limit_counters WHERE key_hash=$1`, [hashOf(unknown)])).rowCount).toBe(0);
        const proposal = await released();
        await ops.query(`UPDATE proposal_links SET expires_at = now() - interval '1 second' WHERE proposal_id=$1`, [proposal.id]);
        await expect(sign(proposal.token)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        expect(await signatures(proposal.id)).toEqual([]);
    });

    it('never signs the Proposal of another link', async () => {
        const mine = await released();
        const other = await released();
        await sign(mine.token);
        expect(await proposalRow(other.id)).toMatchObject({ status: 'sent' });
        expect(await signatures(other.id)).toEqual([]);

        // Even the function owner, with my token set, cannot reach the other Proposal.
        const third = await released();
        const client = await database.rolePool('crm_migrator', 1).connect();
        try {
            await client.query('BEGIN');
            await client.query(`SELECT set_config('app.public_link_hash', $1, true)`, [hashOf(third.token)]);
            const updated = await client.query(`UPDATE proposals SET status='signed', signed_at=now(), signed_source='public_link' WHERE id=$1`, [other.id]);
            expect(updated.rowCount).toBe(0);
            expect((await client.query('SELECT proposal_id FROM proposal_signatures')).rows).toEqual([]);
            await expect(client.query(`INSERT INTO proposal_signatures (organization_id, proposal_id, version, signer_name, signer_email,
                user_agent, signature_type, signature_image, signature_content_type, document_hash, signed_at)
                VALUES ($1,$2,1,'Forged','forged@example.invalid','','draw',$3,'image/png',$4,now())`,
                [org, other.id, SIGNATURE_PNG, hashOf('forged')])).rejects.toMatchObject({ code: '42501' });
        } finally {
            await client.query('ROLLBACK');
            client.release();
        }
    });

    it('checks the real type and size of the image in the database too', async () => {
        const proposal = await released();
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
        const huge = Buffer.concat([SIGNATURE_PNG, Buffer.alloc(512_000)]);
        for (const [signature, image] of [
            [rawSignature, svg],
            [{ ...rawSignature, content_type: 'image/jpeg' }, SIGNATURE_PNG],
            [rawSignature, huge],
        ] as const) {
            expect(await call(proposal.token, signature, image)).toEqual({ outcome: 'invalid' });
        }
        expect(await proposalRow(proposal.id)).toMatchObject({ status: 'sent' });
    });

    it('lets the application only read signatures', async () => {
        const proposal = await released();
        await sign(proposal.token);
        await expect(app.withActor(seller, tx => tx.execute(sql`UPDATE proposal_signatures SET signer_name = 'x'`)))
            .rejects.toMatchObject({ cause: { code: '42501' } });
        await expect(app.withActor(seller, tx => tx.execute(sql`DELETE FROM proposal_signatures`)))
            .rejects.toMatchObject({ cause: { code: '42501' } });
        const seen = await app.withActor(otherSeller, tx => tx.execute(sql`SELECT id FROM proposal_signatures`));
        expect(seen.rows).toEqual([]);
        await expect(publicPool.query('SELECT * FROM proposal_signatures')).rejects.toMatchObject({ code: '42501' });
    });

    it('wins the Opportunity with the signed Proposal as the closing evidence', async () => {
        const proposal = await released();
        const unsigned = await released();
        await sign(proposal.token);
        const win = async (dealId: string, input: object) => {
            const revision = (await fixtures.query('SELECT revision FROM deals WHERE id=$1', [dealId])).rows[0].revision;
            return app.withActor(seller, tx => opportunities.win(seller, tx, dealId, { revision, billing_type: 'direct', ...input }));
        };
        // Neither the Proposal of another Opportunity nor an unsigned one counts.
        await expect(win(unsigned.deal_id, { evidence_proposal_id: proposal.id })).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        await expect(win(unsigned.deal_id, { evidence_proposal_id: unsigned.id })).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        // A manual acceptance is not a client signature.
        const accepted = await released();
        await service.changeStatus(seller, accepted.id, { status: 'signed', revision: accepted.revision });
        await expect(win(accepted.deal_id, { evidence_proposal_id: accepted.id })).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        await expect(win(proposal.deal_id, { evidence_proposal_id: proposal.id, evidence_file_id: randomUUID() }))
            .rejects.toMatchObject({ code: 'CRM_VALIDATION' });

        await win(proposal.deal_id, { evidence_proposal_id: proposal.id });
        const deal = (await fixtures.query(`SELECT stage, billing_type, closing_evidence_file_id, closing_evidence_proposal_id FROM deals WHERE id=$1`, [proposal.deal_id])).rows[0];
        expect(deal).toEqual({ stage: 'won', billing_type: 'direct', closing_evidence_file_id: null, closing_evidence_proposal_id: proposal.id });
    });
});
