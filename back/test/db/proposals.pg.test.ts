import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createProposalsApi } from '../../src/api/proposals';
import { createActorDatabase, type Actor, type ActorTransaction } from '../../src/db/actor';
import { createOpportunitiesService } from '../../src/services/DealService';
import { createAccountsService } from '../../src/services/AccountService';
import { createProposalService } from '../../src/services/ProposalService';
import { proposalContent } from '../fixtures/proposal';
import { pgDsn, useFoundationDatabase } from './pg-harness';
import { sql } from 'drizzle-orm';

describe.skipIf(!pgDsn)('proposals: versions, numbering, ownership and the frozen signed version (Story 7.1)', () => {
    const database = useFoundationDatabase();
    let ops: Pool;
    let fixtures: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let service: ReturnType<typeof createProposalService>;
    let opportunities: ReturnType<typeof createOpportunitiesService>;
    let org: string;
    let admin: Actor;
    let seller: Actor;
    let otherSeller: Actor;
    let operations: Actor;
    const clock = new Date('2026-06-15T12:00:00Z');

    async function seedActor(role: Actor['role']) {
        const id = randomUUID(); const email = `${id}@example.invalid`;
        await ops.query(`INSERT INTO profiles (id, organization_id, name, email, role) VALUES ($1,$2,'Synthetic actor',$3,$4)`, [id, org, email, role]);
        return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
    }
    async function dealWithItem(owner: Actor = seller, accountId?: string) {
        const deal = await opportunities.create(owner, { title: 'Synthetic project', company: 'Synthetic company', account_id: accountId });
        await opportunities.mutateItems(owner, deal.id, { action: 'add', revision: 1, item: {
            name: 'Synthetic server', quantity: 2, pricing_model: 'one_time', is_optional: false, parent_id: null,
            distributor_id: null, is_bid: false, is_usd: false, present_in_usd: false, cost_cents: 100_000,
            usd_cost_cents: null, exchange_rate: null, margin_bps: 2000, explicit_price_cents: null,
        } });
        return deal.id;
    }
    const createProposal = (dealId: string, actor: Actor = seller) =>
        service.save(actor, { mode: 'create', deal_id: dealId, content: proposalContent() });
    const audits = async (id: string) => (await fixtures.query(
        `SELECT action FROM audit_events WHERE entity_id=$1 AND entity='proposals' ORDER BY occurred_at, created_at`, [id])).rows.map(row => row.action);

    beforeAll(async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        ops = database.rolePool('crm_ops'); fixtures = database.rolePool();
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        org = randomUUID();
        await ops.query(`INSERT INTO organizations(id,name,slug,cnpj,primary_color) VALUES ($1,'Synthetic brand',$2,'00.000.000/0001-00','#112233')`, [org, org]);
        admin = await seedActor('admin'); seller = await seedActor('vendedor');
        otherSeller = await seedActor('vendedor'); operations = await seedActor('operacoes');
        service = createProposalService({ runWithActor: app.withActor, now: () => clock });
        opportunities = createOpportunitiesService({ runWithActor: app.withActor, now: () => clock });
    });
    afterAll(() => vi.unstubAllEnvs());

    it('takes items, total and brand from the server, without cost or margin', async () => {
        const proposal = await createProposal(await dealWithItem());
        expect(proposal).toMatchObject({ status: 'draft', current_version: 1, revision: 1, total_cents: 250_000, currency: 'BRL' });
        expect(proposal.number).toMatch(/^PROP-2026-\d{4}$/);
        expect(proposal.document.brand).toMatchObject({ name: 'Synthetic brand', cnpj: '00.000.000/0001-00', primary_color: '#112233' });
        expect(proposal.document.items).toEqual([expect.objectContaining({ name: 'Synthetic server', quantity: 2, unit_price_cents: 125_000 })]);
        expect(JSON.stringify(proposal.document.items)).not.toMatch(/cost|margin/);
        expect(await audits(proposal.id)).toEqual(['proposal.created']);
    });

    it('gives each Proposal a unique number, also under concurrency', async () => {
        const dealId = await dealWithItem();
        const created = await Promise.all([createProposal(dealId), createProposal(dealId), createProposal(dealId)]);
        expect(new Set(created.map(proposal => proposal.number)).size).toBe(3);
    });

    it('saves a new version under the same number, keeps the old one and returns to draft', async () => {
        const first = await createProposal(await dealWithItem());
        const sent = await service.changeStatus(seller, first.id, { status: 'sent', revision: 1 });
        expect(sent).toMatchObject({ status: 'sent' });
        const second = await service.save(seller, { mode: 'new_version', proposal_id: first.id, revision: sent.revision, content: proposalContent('Second title') });
        expect(second).toMatchObject({ number: first.number, current_version: 2, status: 'draft', allow_signature: false, title: 'Second title' });
        expect(second.versions.map(version => version.version)).toEqual([1, 2]);
        expect((await service.get(seller, first.id, 1)).document.title).toBe('Synthetic proposal');
        await expect(service.save(seller, { mode: 'new_version', proposal_id: first.id, revision: sent.revision, content: proposalContent() }))
            .rejects.toMatchObject({ code: 'CRM_CONFLICT' });
    });

    it('limits the Seller to their own Opportunities and Operations to won ones', async () => {
        const dealId = await dealWithItem();
        const proposal = await createProposal(dealId);
        await expect(createProposal(dealId, otherSeller)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(service.get(otherSeller, proposal.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(service.list(operations, dealId)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(createProposal(dealId, operations)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(await service.list(admin, dealId)).toHaveLength(1);
        await ops.query(`UPDATE deals SET stage='won',won_at=now() WHERE id=$1`, [dealId]);
        expect(await service.list(operations, dealId)).toHaveLength(1);
        await expect(createProposal(dealId)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
    });

    it('transfers only the old seller’s open deals and proposal access, atomically and with audit', async () => {
        const accounts = createAccountsService({ runWithActor: app.withActor });
        const account = await accounts.create(seller, { name: 'Cliente sintético' });
        const openId = await dealWithItem(seller, account.id);
        const wonId = await dealWithItem(seller, account.id);
        const lostId = await dealWithItem(seller, account.id);
        const thirdPartyId = await dealWithItem(admin, account.id);
        const open = await createProposal(openId);
        const won = await createProposal(wonId);
        const lost = await createProposal(lostId);
        await ops.query("UPDATE deals SET stage='won', won_at=now() WHERE id=$1", [wonId]);
        await ops.query("UPDATE deals SET stage='lost', lost_at=now(), loss_reason='other' WHERE id=$1", [lostId]);
        const change = { id: account.id, revision: account.revision, seller_id: otherSeller.userId };

        await expect(app.withActor(seller, tx => tx.execute(sql`UPDATE public.deals SET owner_id = ${otherSeller.userId}
            WHERE id = ${openId}`))).rejects.toMatchObject({ cause: { code: '42501' } });
        const migrator = database.rolePool('crm_migrator');
        try {
            await migrator.query(`
                CREATE FUNCTION public.reject_transfer_audit() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN IF NEW.action = 'account.seller_transferred' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$;
                CREATE TRIGGER reject_transfer_audit BEFORE INSERT ON public.audit_events
                FOR EACH ROW EXECUTE FUNCTION public.reject_transfer_audit();
            `);
            await expect(accounts.transfer(seller, change)).rejects.toThrow();
            expect(await accounts.get(seller, { id: account.id })).toMatchObject({ responsible_seller_id: seller.userId });
            await expect(service.get(seller, open.id)).resolves.toMatchObject({ id: open.id });
        } finally {
            await migrator.query('DROP TRIGGER IF EXISTS reject_transfer_audit ON public.audit_events; DROP FUNCTION IF EXISTS public.reject_transfer_audit()');
            await migrator.end();
        }

        const info = await app.withActor(seller, async tx => {
            await tx.execute(sql`UPDATE public.accounts SET responsible_seller_id = ${otherSeller.userId} WHERE id = ${account.id}`);
            const seen = (await tx.execute(sql`SELECT responsible_seller_id, organization_id FROM public.accounts WHERE id = ${account.id}`)).rows;
            const deal = (await tx.execute(sql`SELECT owner_id, stage, account_id, organization_id FROM public.deals WHERE id = ${openId}`)).rows;
            const org = (await tx.execute(sql`SELECT current_setting('app.organization_id', true) AS org, current_user AS u`)).rows;
            const prof = (await tx.execute(sql`SELECT id FROM public.profiles WHERE id = ${otherSeller.userId}`)).rows;
            let result = 'ok';
            try { await tx.execute(sql`SAVEPOINT s1`); await tx.execute(sql`UPDATE public.deals SET owner_id = ${otherSeller.userId} WHERE id = ${openId}`); }
            catch (error) { result = String(error).slice(0, 80); }
            return { seen, deal, org, prof, result };
        });
        const pol = await fixtures.query("select polcmd, pg_get_expr(polwithcheck, polrelid) as wc from pg_policy where polrelid='public.deals'::regclass and polname='deals_commercial_update'");
        throw new Error('DIAG2 ' + pol.rows[0].wc.replace(/\s+/g, ' ') + JSON.stringify(info).length);
        await expect(accounts.transfer(seller, change)).resolves.toMatchObject({
            responsible_seller_id: otherSeller.userId, revision: account.revision + 1,
        });
        await expect(service.get(seller, open.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(service.get(otherSeller, open.id)).resolves.toMatchObject({ id: open.id });
        for (const proposal of [won, lost]) {
            await expect(service.get(seller, proposal.id)).resolves.toMatchObject({ id: proposal.id });
            await expect(service.get(otherSeller, proposal.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        }
        const rows = await fixtures.query('SELECT id, owner_id FROM deals WHERE account_id=$1', [account.id]);
        expect(new Map(rows.rows.map(row => [row.id, row.owner_id]))).toEqual(new Map([
            [openId, otherSeller.userId], [wonId, seller.userId], [lostId, seller.userId], [thirdPartyId, admin.userId],
        ]));
        // The new responsible seller cannot reach another seller's Opportunity outside the transfer.
        const stillAId = await dealWithItem(seller, account.id);
        const grabbed = await app.withActor(otherSeller, async tx => (await tx.execute(sql`UPDATE public.deals
            SET owner_id = ${otherSeller.userId} WHERE id = ${stillAId}`)).rowCount);
        expect(grabbed).toBe(0);
        const event = await fixtures.query('SELECT actor_id, "after" FROM audit_events WHERE entity_id=$1 AND action=$2',
            [account.id, 'account.seller_transferred']);
        expect(event.rows).toEqual([{ actor_id: seller.userId, after: {
            responsible_seller_id: otherSeller.userId, open_opportunities_transferred: 1,
        } }]);
    });

    it('records a manual acceptance with audit and freezes the Proposal, in the service and in the database', async () => {
        const proposal = await createProposal(await dealWithItem());
        await expect(service.changeStatus(otherSeller, proposal.id, { status: 'signed', revision: 1 })).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        const signed = await service.changeStatus(seller, proposal.id, { status: 'signed', revision: 1 });
        expect(signed).toMatchObject({ status: 'signed', signed_source: 'manual', signed_at: clock.toISOString() });
        expect(await audits(proposal.id)).toEqual(['proposal.created', 'proposal.accepted_manually']);
        await expect(service.save(seller, { mode: 'new_version', proposal_id: proposal.id, revision: 2, content: proposalContent() }))
            .rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        await expect(service.changeStatus(admin, proposal.id, { status: 'rejected', revision: 2 })).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        await expect(service.delete(admin, proposal.id, 2)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        // Even bypassing the service, the application role cannot touch it.
        const asApp = (statement: ReturnType<typeof sql>) => app.withActor(admin, async (tx: ActorTransaction) => (await tx.execute(statement)).rowCount);
        expect(await asApp(sql`UPDATE proposals SET status = 'draft', signed_at = NULL, signed_source = NULL, accepted_by = NULL WHERE id = ${proposal.id}`)).toBe(0);
        expect(await asApp(sql`DELETE FROM proposals WHERE id = ${proposal.id}`)).toBe(0);
        await expect(asApp(sql`UPDATE proposal_versions SET title = 'changed' WHERE proposal_id = ${proposal.id}`)).rejects.toThrow();
        await expect(asApp(sql`DELETE FROM proposal_versions WHERE proposal_id = ${proposal.id}`)).rejects.toThrow();
        await expect(asApp(sql`INSERT INTO proposal_versions (proposal_id, version, title, deal_title, customer_name, content, items, distributors, brand, total, currency)
            VALUES (${proposal.id}, 2, 'x', 'x', 'x', '{}', '[]', '[]', '{}', 0, 'BRL')`)).rejects.toThrow();
    });

    it('lets only the Admin remove a never-sent draft, without reusing its number', async () => {
        const dealId = await dealWithItem();
        const draft = await createProposal(dealId);
        await expect(service.delete(seller, draft.id, 1)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service.delete(admin, draft.id, 1)).resolves.toEqual({ id: draft.id });
        expect((await createProposal(dealId)).number).not.toBe(draft.number);
        const sent = await createProposal(dealId);
        await service.changeStatus(seller, sent.id, { status: 'sent', revision: 1 });
        await expect(service.delete(admin, sent.id, 2)).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
    });

    it('opens the editor with the latest content for a new Proposal and the chosen version when editing', async () => {
        const dealId = await dealWithItem();
        const proposal = await createProposal(dealId);
        await service.save(seller, { mode: 'new_version', proposal_id: proposal.id, revision: 1, content: proposalContent('Latest') });
        const fresh = await service.editor(seller, { deal_id: dealId });
        expect(fresh.proposal).toBeNull();
        expect(fresh.content?.editableTexts.proposalTitle).toBe('Latest');
        expect(fresh.items).toHaveLength(1);
        const restoring = await service.editor(seller, { deal_id: dealId, proposal_id: proposal.id, version: 1 });
        expect(restoring.proposal).toMatchObject({ id: proposal.id, revision: 2 });
        expect(restoring.content?.editableTexts.proposalTitle).toBe('Synthetic proposal');
    });

    it('answers the strict contract through the API', async () => {
        const dealId = await dealWithItem();
        const api = createProposalsApi({ requestActor: async () => seller, service });
        const call = async (op: string, args: unknown[]) => {
            const response = await api(new Request('http://localhost/api/crm/proposals', { method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' }, body: JSON.stringify({ op, args }) }));
            return { status: response.status, body: await response.json() };
        };
        const input = { mode: 'create', deal_id: dealId, content: proposalContent() };
        expect(await call('saveProposal', [{ ...input, total_cents: 1 }])).toMatchObject({ status: 400, body: { error: { code: 'CRM_VALIDATION' } } });
        expect(await call('saveProposal', [input])).toMatchObject({ status: 200, body: { ok: true, data: { total_cents: 250_000 } } });
        expect(await call('listProposals', [dealId])).toMatchObject({ status: 200, body: { data: [{ status: 'draft' }] } });
    });
});
