import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { createAccountsService } from '../../src/services/AccountService';
import { createContactsService } from '../../src/services/ContactService';
import { createContactSuggestionService, type ContactSuggestionService } from '../../src/services/ContactSuggestionService';
import { pgDsn, useFoundationDatabase } from './pg-harness';
import { assertDatabaseSchemaCompliance } from './schema-guards';

describe.skipIf(!pgDsn)('contact suggestions from the mailbox (Story 10.6)', () => {
    const database = useFoundationDatabase();
    const orgA = randomUUID();
    const orgB = randomUUID();
    let root: Pool;
    let app: ReturnType<typeof createActorDatabase>;
    let contacts: ReturnType<typeof createContactsService>;
    let accounts: ReturnType<typeof createAccountsService>;
    let admin: Actor, seller: Actor, operations: Actor, foreignAdmin: Actor;
    let inbox: string[] = [];
    let suggestions: ContactSuggestionService;

    const address = () => `${randomUUID()}@example.invalid`;

    /** Each call reads a mailbox holding exactly these senders. */
    async function receive(actor: Actor, ...emails: string[]) {
        inbox = emails;
        return suggestions.refresh(actor);
    }
    const pendingOf = async (actor: Actor) => (await suggestions.list(actor)).map((item) => item.email);
    const suggestionFor = async (actor: Actor, email: string) =>
        (await suggestions.list(actor)).find((item) => item.email === email)!;
    const contactsWith = async (email: string) => (await root.query(
        'SELECT account_id FROM public.contacts WHERE email = $1', [email])).rows;

    beforeAll(async () => {
        const ops = database.rolePool('crm_ops');
        root = database.rolePool();
        app = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => app.close());
        await ops.query(`INSERT INTO public.organizations (id, name, slug)
            VALUES ($1, 'Synthetic suggestions A', $2), ($3, 'Synthetic suggestions B', $4)`, [orgA, orgA, orgB, orgB]);
        async function seedActor(organizationId: string, role: Actor['role']) {
            const email = address();
            await ops.query('INSERT INTO public.profiles (organization_id, name, email, role) VALUES ($1, $2, $3, $4)',
                [organizationId, 'Pessoa Sintética', email, role]);
            return app.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
        }
        admin = await seedActor(orgA, 'admin');
        seller = await seedActor(orgA, 'vendedor');
        operations = await seedActor(orgA, 'operacoes');
        foreignAdmin = await seedActor(orgB, 'admin');
        contacts = createContactsService({ runWithActor: app.withActor });
        accounts = createAccountsService({ runWithActor: app.withActor });
        suggestions = createContactSuggestionService({
            runWithActor: app.withActor,
            contacts,
            mailbox: {
                list: async () => ({
                    emails: inbox.map((email) => ({
                        id: email, sender: { name: 'Remetente Sintético', email, avatar: '' }, subject: 'Assunto',
                        preview: 'Prévia', date: '2026-12-10T00:00:00Z', read: true, labels: [], hasAttachment: false,
                    })),
                    hasMore: false, nextCursor: null,
                    account: { displayName: 'Caixa', email: 'caixa@example.invalid', userPrincipalName: null },
                }),
            },
        });
    });

    it('passes the catalog guards with FORCE RLS on both tables', async () => {
        await expect(assertDatabaseSchemaCompliance(root)).resolves.toBeUndefined();
        const tables = await root.query(`SELECT relrowsecurity, relforcerowsecurity FROM pg_class
            WHERE oid IN ('public.contact_suggestions'::regclass, 'public.contact_suggestion_blocks'::regclass)`);
        expect(tables.rows).toEqual(Array(2).fill({ relrowsecurity: true, relforcerowsecurity: true }));
    });

    it('shows each User only the senders of their own mailbox, Admin included', async () => {
        const email = address();
        await expect(receive(seller, email)).resolves.toEqual({ created: 1, skipped: 0, processed: 1 });
        await expect(receive(seller, email)).resolves.toEqual({ created: 0, skipped: 1, processed: 1 });
        const mine = await suggestionFor(seller, email);

        for (const actor of [admin, operations, foreignAdmin]) {
            expect(await pendingOf(actor)).not.toContain(email);
            await expect(suggestions.reject(actor, mine.id)).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
            const rows = await app.withActor(actor, (tx) => tx.execute(sql`
                SELECT id FROM public.contact_suggestions WHERE id = ${mine.id}::uuid`));
            expect(rows.rows).toEqual([]);
        }
        expect(await pendingOf(seller)).toContain(email);
    });

    it('does not let the application delete a decision or rewrite a sender', async () => {
        const email = address();
        await receive(seller, email);
        const { id } = await suggestionFor(seller, email);

        for (const statement of [
            sql`DELETE FROM public.contact_suggestions WHERE id = ${id}::uuid`,
            sql`UPDATE public.contact_suggestions SET email = 'forjado@example.invalid' WHERE id = ${id}::uuid`,
            sql`DELETE FROM public.contact_suggestion_blocks`,
        ]) {
            await expect(app.withActor(seller, (tx) => tx.execute(statement)))
                .rejects.toMatchObject({ cause: { code: '42501' } });
        }
    });

    it('creates the Contact in the chosen Account and audits without the address', async () => {
        const account = await accounts.create(seller, { name: 'Conta Aprovação' });
        const email = address();
        await receive(seller, email);
        const { id } = await suggestionFor(seller, email);

        await expect(suggestions.approve(seller, { id, account_id: account.id })).resolves.toEqual({ id, status: 'approved' });

        expect(await contactsWith(email)).toEqual([{ account_id: account.id }]);
        expect(await pendingOf(seller)).not.toContain(email);
        await expect(suggestions.approve(seller, { id, account_id: account.id })).rejects.toMatchObject({ code: 'CRM_CONFLICT' });
        const audit = await root.query(`SELECT action, "before", "after" FROM public.audit_events
            WHERE entity_id = $1 ORDER BY action`, [id]);
        expect(audit.rows).toEqual([
            { action: 'contact_suggestion.approved', before: { status: 'pending' }, after: { status: 'approved' } },
            { action: 'contact_suggestion.created', before: null, after: { status: 'pending' } },
        ]);
    });

    it('keeps the suggestion pending when the Account belongs to another Organization', async () => {
        const foreign = await accounts.create(foreignAdmin, { name: 'Conta Externa' });
        const email = address();
        await receive(seller, email);
        const { id } = await suggestionFor(seller, email);

        await expect(suggestions.approve(seller, { id, account_id: foreign.id })).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });

        expect(await contactsWith(email)).toEqual([]);
        expect(await pendingOf(seller)).toContain(email);
    });

    it.each(['reject', 'ignore'] as const)('never suggests again to anyone in the Organization after %s', async (decision) => {
        const email = address();
        await receive(seller, email);
        await receive(admin, email);

        await suggestions[decision](seller, (await suggestionFor(seller, email)).id);

        expect(await pendingOf(admin)).not.toContain(email);
        await expect(receive(operations, email)).resolves.toMatchObject({ created: 0 });
        await expect(receive(foreignAdmin, email)).resolves.toMatchObject({ created: 1 });
    });

    it('does not suggest an address that is already a Contact of the Organization', async () => {
        const account = await accounts.create(admin, { name: 'Conta Existente' });
        const email = address();
        await contacts.create(admin, { account_id: account.id, name: 'Já cadastrado', email });

        await expect(receive(seller, email.toUpperCase())).resolves.toEqual({ created: 0, skipped: 1, processed: 1 });
    });
});
