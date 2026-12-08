import { createAdminClient } from '@/lib/supabase/admin';
import type { Account, AccountContact } from '@/types/account';
import { normalizeCasing, normalizeTaxId, normalizeZip } from '../lib/string-utils';
import { commercialRpcError, readCommercialRows } from '../lib/commercial-rpc-errors';

type AccountRow = Omit<Account, 'contacts' | 'branches'>;
type AccountOption = Pick<Account, 'id' | 'name'>;
type AccountContactRow = AccountContact & { account_id: string };
type AccountBranchRow = Account['branches'][number] & { account_id: string };

const PERSISTED_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const accountFields = ["name","cnpj","ie","segment","status","zip","street","number","complement","neighborhood","city","state","tags","relationship_type","logo_url","payment_terms"] as const;
const contactFields = ["name","email","mobile_phone","landline_phone","role","is_primary"] as const;
const branchFields = ["name","zip","street","number","complement","neighborhood","city","state","cnpj","ie","payment_terms"] as const;
function pickFields(input: Record<string, unknown>, fields: readonly string[]) {
    return Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]]));
}
function accountPayload(input: Partial<Account>) {
    const result = pickFields(input as Record<string, unknown>, accountFields);
    if (input.name !== undefined) result.name = normalizeCasing(input.name, 'name');
    if (input.cnpj !== undefined) result.cnpj = normalizeTaxId(input.cnpj) || null;
    if (input.segment !== undefined) result.segment = normalizeCasing(input.segment, 'name');
    if (input.zip !== undefined) result.zip = normalizeZip(input.zip);
    for (const key of ['street','neighborhood','city','state'] as const) {
        if (input[key] !== undefined) result[key] = normalizeCasing(input[key], 'address');
    }
    return result;
}
function children(input: unknown, fields: readonly string[], mode: 'create'|'update'|'import') {
    if (input === undefined) return null;
    if (!Array.isArray(input)) throw new Error('Dados dos contatos ou filiais inválidos.');
    return input.map(child => {
        if (!child || typeof child !== 'object' || Array.isArray(child)) throw new Error('Dados dos contatos ou filiais inválidos.');
        const result = pickFields(child, fields);
        // Legacy form uses short temporary IDs for new records. A real UUID
        // in edit mode must be verified against the account by the database.
        if (mode === 'update' && typeof child.id === 'string' && PERSISTED_UUID.test(child.id)) result.id = child.id;
        return result;
    });
}

export class AccountService {
    static async getAccounts(userId: string, organizationId: string): Promise<Account[]> {
        const supabase = createAdminClient();
        const query = supabase.from('accounts').select('*')
            .eq('organization_id', organizationId).order('name').order('id');
        const accounts = await readCommercialRows<AccountRow>(
            async (from, to) => query.range(from, to),
            'Não foi possível carregar as empresas.',
        );
        if (accounts.length === 0) return [];

        const contactsQuery = () => supabase.from('account_contacts')
            .select('id, account_id, name, email, mobile_phone, landline_phone, role, is_primary')
            .eq('organization_id', organizationId).order('id');
        const branchesQuery = () => supabase.from('account_branches').select('*')
            .eq('organization_id', organizationId).order('id');
        // Read the parent revision first so concurrent edits still trigger the save conflict check.
        const [contacts, branches] = await Promise.all([
            readCommercialRows<AccountContactRow>(
                async (from, to, last) => {
                    const query = contactsQuery();
                    if (last) query.gt('id', last.id);
                    return query.range(0, to - from);
                },
                'Não foi possível carregar os contatos das empresas.',
            ),
            readCommercialRows<AccountBranchRow>(
                async (from, to, last) => {
                    const query = branchesQuery();
                    if (last) query.gt('id', last.id);
                    return query.range(0, to - from);
                },
                'Não foi possível carregar as filiais das empresas.',
            ),
        ]);
        const accountsById = new Map<string, Account>(accounts.map(acc => [
            acc.id, { ...acc, contacts: [], branches: [], tags: acc.tags || [] },
        ]));
        for (const { account_id, ...contact } of contacts) {
            accountsById.get(account_id)?.contacts.push(contact);
        }
        for (const branch of branches) {
            accountsById.get(branch.account_id)?.branches.push(branch);
        }
        return [...accountsById.values()];
    }

    private static async getAccountOptions(organizationId: string, manufacturersOnly: boolean) {
        const query = createAdminClient().from('accounts').select('id, name')
            .eq('organization_id', organizationId).order('name').order('id');
        if (manufacturersOnly) query.eq('relationship_type', 'Fabricante');
        return readCommercialRows<AccountOption>(
            async (from, to) => query.range(from, to),
            manufacturersOnly ? 'Não foi possível carregar os fabricantes.' : 'Não foi possível carregar as empresas.',
        );
    }

    static async getSimpleAccounts(userId: string, organizationId: string) {
        return this.getAccountOptions(organizationId, false);
    }

    static async getManufacturers(userId: string, organizationId: string) {
        return this.getAccountOptions(organizationId, true);
    }

    private static async saveAccount(userId: string, organizationId: string, mode: 'create'|'update'|'import', id: string|null, input: Partial<Account>) {
        try {
            const revision = mode === 'update' ? input.aggregate_revision : null;
            if (mode === 'update' && (typeof revision !== 'string' || !PERSISTED_UUID.test(revision))) {
                return { success: false as const, error: 'Versão da empresa indisponível. Feche e reabra o cadastro antes de salvar.' };
            }
            const { data, error } = await createAdminClient().rpc('crm_save_account_revisioned', {
                p_org: organizationId, p_actor: userId, p_mode: mode, p_id: id, p_expected_revision: revision,
                p_account: accountPayload(input),
                p_contacts: children(input.contacts, contactFields, mode),
                p_branches: mode === 'import' ? null : children(input.branches, branchFields, mode),
            });
            if (error || data?.success !== true || !data.id || (id && data.id !== id) || data.account?.organization_id !== organizationId ||
                data.account?.id !== data.id || typeof data.account?.aggregate_revision !== 'string' ||
                !PERSISTED_UUID.test(data.account.aggregate_revision) || (mode === 'update' && data.account.aggregate_revision === revision)) {
                return { success: false as const, error: commercialRpcError(error, 'Gravação da empresa não confirmada.') };
            }
            return { success: true as const, data: data.account as Account, created: data.created === true };
        } catch {
            console.error('[AccountService] atomic account save failed');
            return { success: false as const, error: 'Não foi possível salvar a empresa.' };
        }
    }

    static async createAccount(userId: string, organizationId: string, account: Partial<Account>) {
        return this.saveAccount(userId, organizationId, 'create', null, account);
    }

    static async updateAccount(userId: string, organizationId: string, id: string, updates: Partial<Account>) {
        return this.saveAccount(userId, organizationId, 'update', id, updates);
    }

    static async deleteAccount(userId: string, organization_id: string, id: string) {
        const { data, error } = await createAdminClient().rpc('crm_delete_empty_record', {
            p_org: organization_id, p_actor: userId, p_kind: 'account', p_id: id,
        });
        if (error || data?.success !== true || data.id !== id) return { success: false, error: commercialRpcError(error, 'Exclusão não confirmada.') };
        return { success: true };
    }

    static async bulkCreateAccounts(userId: string, organizationId: string, accounts: any[]) {
        const results = { created: 0, updated: 0, failed: 0, errors: [] as string[] };
        if (!Array.isArray(accounts) || accounts.length > 1000) throw new Error('Lote de empresas inválido.');
        // A failed contact invalidates that company's transaction, not the
        // already completed transactions of the other companies in the batch.
        for (const account of accounts) {
            const result = await this.saveAccount(userId, organizationId, 'import', null, account);
            if (!result.success) {
                results.failed++;
                results.errors.push(result.error);
            } else if (result.created) results.created++;
            else results.updated++;
        }
        return results;
    }
}
