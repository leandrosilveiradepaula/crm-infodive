import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createProposalsApi } from '../../src/api/proposals';
import { createActorDatabase, type Actor, type ActorTransaction } from '../../src/db/actor';
import { createAcceptanceTermService } from '../../src/services/AcceptanceTermService';
import { createOpportunitiesService } from '../../src/services/DealService';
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
    async function dealWithItem(owner: Actor = seller) {
        const deal = await opportunities.create(owner, { title: 'Synthetic project', company: 'Synthetic company' });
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
        const sent = await service.changeStatus(seller, first.id, { status: 'sent', revision: 1, allow_signature: true });
        expect(sent).toMatchObject({ status: 'sent', allow_signature: true });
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
        await service.changeStatus(seller, sent.id, { status: 'sent', revision: 1, allow_signature: false });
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

    it('reads the acceptance term from the Opportunity, only for who can see its delivery (Story 7.2)', async () => {
        const dealId = await dealWithItem();
        const terms = createAcceptanceTermService({ runWithActor: app.withActor });
        const sources = await terms.load(seller, dealId);
        expect(sources).toMatchObject({ dealTitle: 'Synthetic Project', customerName: 'Synthetic Company', items: [{ name: 'Synthetic server', quantity: 2 }] });
        expect(sources.technicalLeadName).toMatch(/@example\.invalid$/);
        await expect(terms.load(otherSeller, dealId)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await expect(terms.load(operations, dealId)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        await ops.query(`UPDATE deals SET stage='won',won_at=now() WHERE id=$1`, [dealId]);
        expect((await terms.load(operations, dealId)).items).toHaveLength(1);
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
