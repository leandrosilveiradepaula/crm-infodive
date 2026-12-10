import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createCustomersApi } from '../../src/api/customers';
import { createActorDatabase, type Actor } from '../../src/db/actor';
import { auditEvents } from '../../src/db/schema';
import { createAccountsService } from '../../src/services/AccountService';
import { createContactsService } from '../../src/services/ContactService';
import { pgDsn, useFoundationDatabase } from './pg-harness';

const origin = 'https://import.synthetic.invalid';
const CNPJ_A = '11.222.333/0001-81';
const CNPJ_B = '11.444.777/0001-61';
const CNPJ_C = '45.723.174/0001-10';

describe.skipIf(!pgDsn)('account import from spreadsheet (Story 5.3)', () => {
    const database = useFoundationDatabase();
    let db: ReturnType<typeof createActorDatabase>;
    let accounts: ReturnType<typeof createAccountsService>;
    let contacts: ReturnType<typeof createContactsService>;

    beforeAll(async () => {
        db = createActorDatabase({ env: { DATABASE_URL: database.roleDsn('crm_app') } });
        database.onCleanup(() => db.close());
        accounts = createAccountsService({ runWithActor: db.withActor });
        contacts = createContactsService({ runWithActor: db.withActor });
    });

    /** Cada teste usa uma Organização própria para o mesmo CNPJ não colidir entre casos. */
    async function newOrganization() {
        const organizationId = randomUUID();
        const emails = { admin: `admin-${organizationId}@example.invalid`, vendedor: `seller-${organizationId}@example.invalid` };
        const ops = database.rolePool('crm_ops');
        try {
            await ops.query("INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Synthetic import', $2)", [organizationId, randomUUID()]);
            await ops.query(`INSERT INTO public.profiles (organization_id, name, email, role) VALUES
                ($1, 'Synthetic admin', $2, 'admin'), ($1, 'Synthetic seller', $3, 'vendedor')`,
            [organizationId, emails.admin, emails.vendedor]);
        } finally { await ops.end(); }
        const actor = (email: string): Promise<Actor> => db.resolveActor({ authUserId: randomUUID(), msOid: randomUUID(), email });
        return { organizationId, admin: await actor(emails.admin), seller: await actor(emails.vendedor) };
    }

    async function auditActions(actor: Actor, entityId: string) {
        const events = await db.withActor(actor, tx => tx.select().from(auditEvents).where(eq(auditEvents.entity_id, entityId)));
        return events.map(event => event.action).sort();
    }

    it('writes the valid rows with contacts and audit, and reports each invalid row with its reason', async () => {
        const { admin } = await newOrganization();

        const report = await accounts.importAccounts(admin, { rows: [
            { name: 'Alpha', cnpj: CNPJ_A, city: 'Curitiba', contacts: [{ name: 'Ana', email: 'ANA@EXAMPLE.INVALID' }] },
            { name: 'Sem documento' },
            { name: 'Pessoa física', cnpj: '123.456.789-09' },
            { name: 'Beta', cnpj: CNPJ_B },
        ] });

        expect(report).toEqual({ created: 2, updated: 0, failed: 2, errors: [
            'Linha 2: CNPJ é obrigatório na importação.',
            'Linha 3: CPF não é aceito na importação. Informe um CNPJ com 14 dígitos.',
        ] });
        const saved = await accounts.list(admin);
        expect(saved.map(account => account.name)).toEqual(['Alpha', 'Beta']);
        expect(saved[0].contacts).toMatchObject([{ name: 'Ana', email: 'ana@example.invalid', is_primary: true }]);
        expect(await auditActions(admin, saved[0].id)).toEqual(['account.created']);
        expect(await auditActions(admin, saved[0].contacts[0].id)).toEqual(['contact.created']);
    });

    it('updates the Account with the same CNPJ only in the filled columns, bumping revision', async () => {
        const { admin } = await newOrganization();
        const existing = await accounts.create(admin, {
            name: 'Nome antigo', cnpj: CNPJ_A, city: 'Curitiba', segment: 'Varejo', relationship_type: 'Parceiro',
            tags: ['vip'], branches: [{ name: 'Filial mantida' }],
        });
        await contacts.create(admin, { account_id: existing.id, name: 'Ana original', email: 'ana@example.invalid', is_primary: true });

        const report = await accounts.importAccounts(admin, { rows: [
            { name: 'Nome novo', cnpj: '11222333000181', state: 'PR', contacts: [{ name: 'Ana da planilha', email: 'Ana@Example.invalid' }] },
            { name: 'Nome novo', cnpj: CNPJ_A, contacts: [{ name: 'Bruno', email: 'bruno@example.invalid' }] },
        ] });

        expect(report).toEqual({ created: 0, updated: 2, failed: 0, errors: [] });
        const updated = await accounts.get(admin, { id: existing.id });
        expect(updated).toMatchObject({
            name: 'Nome novo', state: 'PR', city: 'Curitiba', segment: 'Varejo', relationship_type: 'Parceiro',
            tags: ['vip'], revision: existing.revision + 2,
        });
        expect(updated.branches.map(branch => branch.name)).toEqual(['Filial mantida']);
        expect(updated.contacts.map(contact => [contact.name, contact.is_primary])).toEqual([
            ['Ana original', true], ['Bruno', false],
        ]);
        expect(await auditActions(admin, existing.id)).toEqual(['account.created', 'account.updated', 'account.updated']);
    });

    it('never matches an Account of another Organization', async () => {
        const first = await newOrganization();
        const second = await newOrganization();
        await accounts.importAccounts(first.admin, { rows: [{ name: 'Da primeira', cnpj: CNPJ_A }] });

        const report = await accounts.importAccounts(second.admin, { rows: [{ name: 'Da segunda', cnpj: CNPJ_A }] });

        expect(report).toMatchObject({ created: 1, updated: 0 });
        expect((await accounts.list(first.admin)).map(account => account.name)).toEqual(['Da primeira']);
    });

    it('rolls back only the row the database refuses, and the whole file on an unexpected failure', async () => {
        const { admin } = await newOrganization();
        const migrator = database.rolePool('crm_migrator');
        try {
            await migrator.query(`CREATE FUNCTION public.reject_import_test_account() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                    IF NEW.name = 'Conflito sintético' THEN RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'synthetic conflict'; END IF;
                    IF NEW.name = 'Falha sintética' THEN RAISE EXCEPTION 'synthetic failure'; END IF;
                    RETURN NEW; END $$;
                CREATE TRIGGER reject_import_test_account BEFORE INSERT ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.reject_import_test_account();`);

            const report = await accounts.importAccounts(admin, { rows: [
                { name: 'Antes', cnpj: CNPJ_A },
                { name: 'Conflito sintético', cnpj: CNPJ_B },
                { name: 'Depois', cnpj: CNPJ_C },
            ] });
            expect(report).toMatchObject({ created: 2, failed: 1, errors: [expect.stringContaining('Linha 2: Já existe')] });
            expect((await accounts.list(admin)).map(account => account.name)).toEqual(['Antes', 'Depois']);

            await expect(accounts.importAccounts(admin, { rows: [
                { name: 'Nova', cnpj: CNPJ_B }, { name: 'Falha sintética', cnpj: '11.222.333/0002-62' },
            ] })).rejects.toThrow();
            expect((await accounts.list(admin)).map(account => account.name)).toEqual(['Antes', 'Depois']);
        } finally {
            await migrator.query('DROP TRIGGER IF EXISTS reject_import_test_account ON public.accounts; DROP FUNCTION IF EXISTS public.reject_import_test_account()');
            await migrator.end();
        }
    });

    it('imports through the API for Admin and refuses a Seller', async () => {
        const { admin, seller } = await newOrganization();
        vi.stubEnv('SITE_URL', origin);
        try {
            const call = (actor: Actor) => createCustomersApi({ requireActor: async () => actor, accountService: accounts })(
                new Request(`${origin}/api/crm/customers`, {
                    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ op: 'importAccounts', args: [{ rows: [{ name: 'Pela API', cnpj: CNPJ_A }] }] }),
                }),
            );
            expect((await call(seller)).status).toBe(403);
            const response = await call(admin);
            expect(response.status).toBe(200);
            expect(await response.json()).toEqual({ ok: true, data: { created: 1, updated: 0, failed: 0, errors: [] } });
        } finally { vi.unstubAllEnvs(); }
    });
});
