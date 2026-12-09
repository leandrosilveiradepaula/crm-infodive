import { createAdminClient } from '../lib/supabase/admin';
import { type Account } from '../contracts/account';
import { MAX_ACCOUNT_IMPORT_ROWS, validateAccountImportRow } from '../contracts/customer-import';
import { normalizeCasing, normalizeTaxId, normalizeZip } from '../contracts/string-utils';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { logOperationalError } from '../lib/operational-telemetry';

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
        const { data, error } = await supabase
            .from('accounts')
            .select(`
                *,
                contacts:account_contacts(*),
                branches:account_branches(*)
            `)
            .eq('organization_id', organizationId)
            .order('name');

        if (error) {
            logOperationalError('service.account.fetch', error);
            return [];
        }

        return data.map((acc) => ({
            ...acc,
            contacts: (acc.contacts || []).map((c) => ({
                id: c.id,
                name: c.name,
                email: c.email,
                mobile_phone: c.mobile_phone,
                landline_phone: c.landline_phone,
                role: c.role,
                is_primary: c.is_primary
            })),
            tags: acc.tags || []
        })) as unknown as Account[];
    }

    static async getSimpleAccounts(userId: string, organizationId: string) {
        const supabase = createAdminClient();

        const { data, error } = await supabase
            .from('accounts')
            .select('id, name')
            .eq('organization_id', organizationId)
            .order('name', { ascending: true });

        if (error) {
            logOperationalError('service.account.fetch_simple', error);
            return [];
        }

        return data || [];
    }

    static async getManufacturers(userId: string, organizationId: string) {
        const supabase = createAdminClient();

        const { data, error } = await supabase
            .from('accounts')
            .select('id, name')
            .eq('organization_id', organizationId)
            .eq('relationship_type', 'Fabricante')
            .order('name', { ascending: true });

        if (error) {
            logOperationalError('service.account.fetch_manufacturers', error);
            return [];
        }

        return data || [];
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
            const accountRow = data?.account && typeof data.account === 'object' && !Array.isArray(data.account)
                ? (data.account as Record<string, unknown>)
                : null;
            if (error || data?.success !== true || typeof data.id !== 'string' || !data.id || (id && data.id !== id) ||
                accountRow?.organization_id !== organizationId ||
                accountRow?.id !== data.id || typeof accountRow?.aggregate_revision !== 'string' ||
                !PERSISTED_UUID.test(accountRow.aggregate_revision) || (mode === 'update' && accountRow.aggregate_revision === revision)) {
                return { success: false as const, error: commercialRpcError(error, 'Gravação da empresa não confirmada.') };
            }
            return { success: true as const, data: accountRow as unknown as Account, created: data.created === true };
        } catch (err) {
            logOperationalError('service.account.save', err);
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

    static async bulkCreateAccounts(userId: string, organizationId: string, accounts: unknown[]) {
        const results = { created: 0, updated: 0, failed: 0, errors: [] as string[] };
        if (!Array.isArray(accounts) || accounts.length === 0) {
            throw new Error('Lote de empresas inválido.');
        }
        if (accounts.length > MAX_ACCOUNT_IMPORT_ROWS) {
            throw new Error(`A importação permite no máximo ${MAX_ACCOUNT_IMPORT_ROWS} contas por arquivo.`);
        }
        // A failed row or contact invalidates only that company's transaction,
        // without blocking the remaining valid rows in the batch.
        for (let index = 0; index < accounts.length; index++) {
            const rowNumber = index + 1;
            const validation = validateAccountImportRow(accounts[index]);
            if (!validation.valid) {
                results.failed++;
                results.errors.push(`Linha ${rowNumber}: ${validation.reason}`);
                continue;
            }
            const account = validation.account as Partial<Account>;
            const result = await this.saveAccount(userId, organizationId, 'import', null, account);
            if (!result.success) {
                results.failed++;
                results.errors.push(`Linha ${rowNumber}: ${result.error}`);
            } else if (result.created) {
                results.created++;
            } else {
                results.updated++;
            }
        }
        return results;
    }
}
