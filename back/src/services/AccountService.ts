import { createAdminClient } from '../lib/supabase/admin';
import {
    accountBillingUpdateInputSchema,
    accountCreateInputSchema,
    accountDocumentConfirmInputSchema,
    accountDocumentDeleteInputSchema,
    accountDocumentDownloadInputSchema,
    accountDocumentListInputSchema,
    accountDocumentUploadRequestInputSchema,
    accountIdInputSchema,
    accountUpdateInputSchema,
    type Account,
    type AccountDocumentRecord,
    type AccountRecord,
} from '../contracts/account';
import { CrmApiError } from '../contracts/api-rpc';
import { MAX_ACCOUNT_IMPORT_ROWS, validateAccountImportRow } from '../contracts/customer-import';
import type { PresignedDownloadGrant, PresignedUploadGrant } from '../contracts/stored-file';
import { normalizeCasing, normalizeTaxId, normalizeZip } from '../contracts/string-utils';
import { withActor, type Actor, type ActorTransaction } from '../db/actor';
import {
    hasNonBillingAccountMutation,
    normalizeAccountFields,
    normalizeBillingFields,
    type NormalizedBillingData,
} from '../domain/account-validation';
import { canAccessPermission } from '../domain/permission-matrix';
import { commercialRpcError } from '../lib/commercial-rpc-errors';
import { logOperationalError } from '../lib/operational-telemetry';
import {
    attachAccountDocument,
    deleteAccountWithDependents,
    findAccountById,
    findActiveAccountDocumentById,
    getRegisteredAccountLinkCheckers,
    insertAccount,
    listAccountDocuments,
    listAccounts,
    lockAccountAggregate,
    softDeleteAccountDocument,
    updateAccountBilling,
    updateAccountFull,
    type AccountLinkChecker,
} from '../repositories/accounts-repository';
import { createS3StorageBucketRepository, type StorageBucketPort } from '../repositories/storage-bucket-repository';
import { createDatabaseStoredFilesStore } from '../repositories/stored-files-repository';
import { createFileStorageService } from './FileStorageService';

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
        if (mode === 'update' && typeof child.id === 'string' && PERSISTED_UUID.test(child.id)) result.id = child.id;
        return result;
    });
}

/**
 * Métodos legados no Supabase mantidos para domínios ainda não portados para o banco novo.
 * Cada método indica a história responsável pela sua remoção.
 */
export class AccountService {
    /** Legado Supabase: será retirado na Story 5.2 quando Contatos e seletores legados migrarem para o banco novo. */
    static async getAccounts(userId: string, organizationId: string): Promise<Account[]> {
        void userId;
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

    /** Legado Supabase: será retirado na Story 6.1 quando o funil portar para o banco novo. */
    static async getSimpleAccounts(userId: string, organizationId: string) {
        void userId;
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

    /** Legado Supabase: será retirado na Story 5.5 quando o Catálogo portar para o banco novo. */
    static async getManufacturers(userId: string, organizationId: string) {
        void userId;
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

    /** Legado Supabase: mantido apenas como base da importação até a Story 5.3 portar bulkCreateAccounts. */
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

    /** Legado Supabase: será retirado na Story 5.3 junto com a remoção de saveAccount legado. */
    static async createAccount(userId: string, organizationId: string, account: Partial<Account>) {
        return this.saveAccount(userId, organizationId, 'create', null, account);
    }

    /** Legado Supabase: será retirado na Story 5.3 junto com a remoção de saveAccount legado. */
    static async updateAccount(userId: string, organizationId: string, id: string, updates: Partial<Account>) {
        return this.saveAccount(userId, organizationId, 'update', id, updates);
    }

    /** Legado Supabase: será retirado na Story 5.3 quando o caminho legado de contas for encerrado. */
    static async deleteAccount(userId: string, organization_id: string, id: string) {
        const { data, error } = await createAdminClient().rpc('crm_delete_empty_record', {
            p_org: organization_id, p_actor: userId, p_kind: 'account', p_id: id,
        });
        if (error || data?.success !== true || data.id !== id) return { success: false, error: commercialRpcError(error, 'Exclusão não confirmada.') };
        return { success: true };
    }

    /** Legado Supabase: será portado e substituído na Story 5.3 (importação de Contas por planilha no banco novo). */
    static async bulkCreateAccounts(userId: string, organizationId: string, accounts: unknown[]) {
        const results = { created: 0, updated: 0, failed: 0, errors: [] as string[] };
        if (!Array.isArray(accounts) || accounts.length === 0) {
            throw new Error('Lote de empresas inválido.');
        }
        if (accounts.length > MAX_ACCOUNT_IMPORT_ROWS) {
            throw new Error(`A importação permite no máximo ${MAX_ACCOUNT_IMPORT_ROWS} contas por arquivo.`);
        }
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

/** Serviço de Contas, Filiais e Documentos no banco novo com RLS, revision e auditoria transacional (Story 5.1). */
export function createAccountsService(deps: {
    readonly runWithActor?: typeof withActor;
    readonly bucket?: StorageBucketPort;
    readonly linkCheckers?: readonly AccountLinkChecker[];
} = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    let bucket = deps.bucket;

    function getLinkCheckers(): readonly AccountLinkChecker[] {
        return deps.linkCheckers ?? getRegisteredAccountLinkCheckers();
    }

    function fileService(tx?: ActorTransaction) {
        // Reutiliza a tx do caso de uso para confirmar arquivo, vínculo e auditoria juntos (AD-17).
        const execute = tx
            ? <T>(_actor: Actor, work: (currentTx: ActorTransaction) => Promise<T>) => work(tx)
            : runWithActor;
        return createFileStorageService<Actor>({
            bucket: bucket ??= createS3StorageBucketRepository(),
            store: createDatabaseStoredFilesStore(execute),
            resolveParent: async (actor, entityType, entityId) => {
                if (entityType !== 'account') return null;
                const account = await execute(actor, (currentTx) => findAccountById(currentTx, entityId));
                return account ? { organizationId: account.organization_id } : null;
            },
        });
    }

    function assertCanRead(actor: Actor): void {
        if (!canAccessPermission(actor, 'clients:read', { organizationId: actor.organizationId })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
    }

    async function list(actor: Actor): Promise<AccountRecord[]> {
        assertCanRead(actor);
        return runWithActor(actor, listAccounts);
    }

    async function get(actor: Actor, rawInput: unknown): Promise<AccountRecord> {
        assertCanRead(actor);
        const parsed = accountIdInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        const record = await runWithActor(actor, (tx) => findAccountById(tx, parsed.data.id));
        if (!record) {
            throw new CrmApiError('CRM_NOT_FOUND', 'Conta não encontrada.');
        }
        return record;
    }

    async function create(actor: Actor, rawInput: unknown): Promise<AccountRecord> {
        if (!canAccessPermission(actor, 'clients:create', { organizationId: actor.organizationId })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        const parsed = accountCreateInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        const normalized = normalizeAccountFields(parsed.data);
        if (!normalized.ok) {
            throw new CrmApiError('CRM_VALIDATION', normalized.reason);
        }
        return runWithActor(actor, (tx) => insertAccount(tx, normalized.value));
    }

    async function update(actor: Actor, rawInput: unknown): Promise<AccountRecord> {
        const canEditAll = canAccessPermission(actor, 'clients:edit', { organizationId: actor.organizationId });
        const canEditBilling = canAccessPermission(actor, 'clients:edit_billing', { organizationId: actor.organizationId });
        if (!canEditAll && !canEditBilling) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        const parsed = accountUpdateInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        const normalized = normalizeAccountFields(parsed.data);
        if (!normalized.ok) {
            throw new CrmApiError('CRM_VALIDATION', normalized.reason);
        }

        if (canEditAll) {
            return runWithActor(actor, (tx) =>
                updateAccountFull(tx, parsed.data.id, parsed.data.revision, normalized.value),
            );
        }

        // Operações só pode alterar campos de faturamento da Conta e de filiais existentes.
        return runWithActor(actor, async (tx) => {
            const locked = await lockAccountAggregate(tx, parsed.data.id);
            if (!locked) {
                throw new CrmApiError('CRM_NOT_FOUND', 'Conta não encontrada.');
            }
            if (locked.account.revision !== parsed.data.revision) {
                throw new CrmApiError('CRM_CONFLICT');
            }
            if (hasNonBillingAccountMutation(locked.account, locked.branches, normalized.value)) {
                throw new CrmApiError(
                    'CRM_FORBIDDEN',
                    'Operações só pode editar campos de faturamento da Conta e de filiais existentes.',
                );
            }
            const billing: NormalizedBillingData = {
                cnpj: normalized.value.cnpj,
                ie: normalized.value.ie,
                zip: normalized.value.zip,
                street: normalized.value.street,
                number: normalized.value.number,
                complement: normalized.value.complement,
                neighborhood: normalized.value.neighborhood,
                city: normalized.value.city,
                state: normalized.value.state,
                payment_terms: normalized.value.payment_terms,
            };
            const branchPatches = normalized.value.branches?.map((branch) => ({
                id: branch.id!,
                cnpj: branch.cnpj,
                ie: branch.ie,
                zip: branch.zip,
                street: branch.street,
                number: branch.number,
                complement: branch.complement,
                neighborhood: branch.neighborhood,
                city: branch.city,
                state: branch.state,
                payment_terms: branch.payment_terms,
            }));
            return updateAccountBilling(tx, parsed.data.id, parsed.data.revision, billing, branchPatches);
        });
    }

    async function updateBilling(actor: Actor, rawInput: unknown): Promise<AccountRecord> {
        const allowed = canAccessPermission(actor, 'clients:edit_billing', { organizationId: actor.organizationId })
            || canAccessPermission(actor, 'clients:edit', { organizationId: actor.organizationId });
        if (!allowed) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        const parsed = accountBillingUpdateInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        const normalizedBilling = normalizeBillingFields(parsed.data);
        if (!normalizedBilling.ok) {
            throw new CrmApiError('CRM_VALIDATION', normalizedBilling.reason);
        }

        let branchPatches: Array<{ readonly id: string } & NormalizedBillingData> | undefined;
        if (parsed.data.branches !== undefined) {
            branchPatches = [];
            const seenIds = new Set<string>();
            const seenCnpjs = new Set<string>();
            for (let i = 0; i < parsed.data.branches.length; i += 1) {
                const rawBranch = parsed.data.branches[i];
                if (seenIds.has(rawBranch.id)) {
                    throw new CrmApiError('CRM_VALIDATION', 'Filial duplicada na mesma solicitação.');
                }
                seenIds.add(rawBranch.id);
                const normalizedBranch = normalizeBillingFields(rawBranch, `Filial ${i + 1}`);
                if (!normalizedBranch.ok) {
                    throw new CrmApiError('CRM_VALIDATION', normalizedBranch.reason);
                }
                if (normalizedBranch.value.cnpj) {
                    if (seenCnpjs.has(normalizedBranch.value.cnpj)) {
                        throw new CrmApiError('CRM_VALIDATION', 'Duas filiais não podem usar o mesmo CNPJ.');
                    }
                    seenCnpjs.add(normalizedBranch.value.cnpj);
                }
                branchPatches.push({ id: rawBranch.id, ...normalizedBranch.value });
            }
        }

        return runWithActor(actor, (tx) =>
            updateAccountBilling(tx, parsed.data.id, parsed.data.revision, normalizedBilling.value, branchPatches),
        );
    }

    async function remove(actor: Actor, rawInput: unknown): Promise<{ readonly id: string; readonly deleted: true }> {
        if (!canAccessPermission(actor, 'clients:delete', { organizationId: actor.organizationId, hasLinks: false })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        const parsed = accountIdInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }

        const result = await runWithActor(actor, (tx) =>
            deleteAccountWithDependents(tx, parsed.data.id, getLinkCheckers()),
        );

        if (result.outcome === 'not_found') {
            throw new CrmApiError('CRM_NOT_FOUND', 'Conta não encontrada.');
        }
        if (result.outcome === 'linked') {
            throw new CrmApiError('CRM_CONFLICT', result.reason);
        }
        return { id: result.id, deleted: true };
    }

    async function listDocuments(actor: Actor, rawInput: unknown): Promise<AccountDocumentRecord[]> {
        assertCanRead(actor);
        const parsed = accountDocumentListInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        return runWithActor(actor, (tx) => listAccountDocuments(tx, parsed.data.account_id));
    }

    async function requestDocumentUpload(actor: Actor, rawInput: unknown): Promise<PresignedUploadGrant> {
        if (!canAccessPermission(actor, 'clients:edit', { organizationId: actor.organizationId })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        const parsed = accountDocumentUploadRequestInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        return runWithActor(actor, async (tx) => {
            const parent = await lockAccountAggregate(tx, parsed.data.account_id);
            if (!parent) throw new CrmApiError('CRM_NOT_FOUND', 'Conta não encontrada.');
            return fileService(tx).authorizeUpload(actor, {
                entity_type: 'account',
                entity_id: parsed.data.account_id,
                category: parsed.data.category,
                file_name: parsed.data.file_name,
                content_type: parsed.data.content_type,
                size_bytes: parsed.data.size_bytes,
            });
        });
    }

    async function confirmDocumentUpload(actor: Actor, rawInput: unknown): Promise<AccountDocumentRecord> {
        if (!canAccessPermission(actor, 'clients:edit', { organizationId: actor.organizationId })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        const parsed = accountDocumentConfirmInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        return runWithActor(actor, async (tx) => {
            const parent = await lockAccountAggregate(tx, parsed.data.account_id);
            if (!parent) throw new CrmApiError('CRM_NOT_FOUND', 'Conta não encontrada.');
            await fileService(tx).confirmUpload(
                actor,
                { file_id: parsed.data.file_id },
                {
                    authorize: (_actor, _action, file) =>
                        !file || (file.entity_type === 'account' && file.entity_id === parsed.data.account_id),
                },
            );
            return attachAccountDocument(tx, {
                accountId: parsed.data.account_id,
                storedFileId: parsed.data.file_id,
                category: parsed.data.category,
                description: parsed.data.description,
            });
        });
    }

    async function getDocumentDownload(actor: Actor, rawInput: unknown): Promise<PresignedDownloadGrant> {
        assertCanRead(actor);
        const parsed = accountDocumentDownloadInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        const doc = await runWithActor(actor, (tx) => findActiveAccountDocumentById(tx, parsed.data.document_id));
        if (!doc) {
            throw new CrmApiError('CRM_NOT_FOUND', 'Documento não encontrado.');
        }
        return fileService().authorizeDownload(actor, { file_id: doc.stored_file_id });
    }

    async function deleteDocument(actor: Actor, rawInput: unknown): Promise<{ readonly id: string; readonly deleted: true }> {
        if (!canAccessPermission(actor, 'files:delete', { organizationId: actor.organizationId })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        const parsed = accountDocumentDeleteInputSchema.safeParse(rawInput);
        if (!parsed.success) {
            throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        }
        const deleted = await runWithActor(actor, (tx) => softDeleteAccountDocument(tx, parsed.data.document_id));
        if (!deleted) {
            throw new CrmApiError('CRM_NOT_FOUND', 'Documento não encontrado.');
        }
        return { id: deleted.id, deleted: true };
    }

    return {
        list,
        get,
        create,
        update,
        updateBilling,
        remove,
        listDocuments,
        requestDocumentUpload,
        confirmDocumentUpload,
        getDocumentDownload,
        deleteDocument,
    };
}
