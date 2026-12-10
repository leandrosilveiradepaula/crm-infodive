import { ACCOUNT_RELATIONSHIP_TYPES, accountCreateInputSchema } from '../contracts/account';
import { contactCreateInputSchema, type ContactCreateInput } from '../contracts/contact';
import { CUSTOMER_IMPORT_FIELDS, type AccountImportRow } from '../contracts/customer-import';
import { onlyDigits } from '../contracts/string-utils';
import {
    normalizeAccountFields,
    normalizeAndValidateCnpj,
    type NormalizedAccountData,
    type ValidationResult,
} from './account-validation';
import { normalizeContactFields } from './contact-validation';

const ACCOUNT_COLUMNS = [
    'name', 'cnpj', 'ie', 'segment', 'relationship_type', 'zip',
    'street', 'number', 'complement', 'neighborhood', 'city', 'state',
] as const;
type AccountColumn = (typeof ACCOUNT_COLUMNS)[number];

export type ImportedContact = Omit<ContactCreateInput, 'account_id' | 'is_primary'>;

export interface PreparedImportRow {
    readonly cnpj: string;
    /** Conta completa, com os padrões do cadastro; usada quando o CNPJ ainda não existe. */
    readonly account: NormalizedAccountData;
    /** Colunas preenchidas na planilha; só elas sobrescrevem uma Conta existente. */
    readonly filledColumns: readonly AccountColumn[];
    readonly contact: ImportedContact | null;
}

const fail = (reason: string) => ({ ok: false, reason }) as const;

function requireCnpj(value: string | undefined): ValidationResult<string> {
    if (!value?.trim()) return fail('CNPJ é obrigatório na importação.');
    if (onlyDigits(value).length === 11) return fail('CPF não é aceito na importação. Informe um CNPJ com 14 dígitos.');
    const cnpj = normalizeAndValidateCnpj(value);
    if (!cnpj.ok) return cnpj;
    return cnpj.value ? { ok: true, value: cnpj.value } : fail('CNPJ é obrigatório na importação.');
}

function fieldLabel(key: unknown): string {
    return CUSTOMER_IMPORT_FIELDS.find((field) => field.key === key)?.label ?? 'Registro';
}

function prepareContact(row: AccountImportRow): ValidationResult<ImportedContact | null> {
    const raw = row.contacts?.[0];
    if (!raw) return { ok: true, value: null };
    const parsed = contactCreateInputSchema.omit({ account_id: true }).safeParse({ ...raw, email: raw.email?.trim() ?? '' });
    if (!parsed.success) {
        return fail(parsed.error.issues[0]?.path[0] === 'email' ? 'E-mail de contato inválido.' : 'Dados de contato inválidos.');
    }
    const normalized = normalizeContactFields({ ...parsed.data, account_id: '' });
    if (!normalized.ok) return fail(`Contato: ${normalized.reason}`);
    const { name, email, mobile_phone, landline_phone, role, linkedin } = normalized.value;
    return { ok: true, value: { name, email, mobile_phone, landline_phone, role, linkedin } };
}

export function prepareAccountImportRow(row: AccountImportRow): ValidationResult<PreparedImportRow> {
    if (!row.name.trim()) return fail('Razão social / nome é obrigatório.');
    const cnpj = requireCnpj(row.cnpj);
    if (!cnpj.ok) return cnpj;

    const filledColumns = ACCOUNT_COLUMNS.filter((column) => row[column]?.trim());
    const columns: Partial<Record<AccountColumn, string>> = Object.fromEntries(
        filledColumns.map((column) => [column, row[column]?.trim()]),
    );
    if (columns.relationship_type) {
        const wanted = columns.relationship_type.toLowerCase();
        const match = ACCOUNT_RELATIONSHIP_TYPES.find((type) => type.toLowerCase() === wanted);
        if (!match) return fail('Relacionamento inválido. Use Cliente, Parceiro, Fornecedor, Distribuidor, Fabricante ou Outro.');
        columns.relationship_type = match;
    }

    const parsed = accountCreateInputSchema.safeParse({ ...columns, cnpj: cnpj.value });
    if (!parsed.success) return fail(`${fieldLabel(parsed.error.issues[0]?.path[0])}: valor inválido ou longo demais.`);
    const account = normalizeAccountFields(parsed.data);
    if (!account.ok) return account;
    const contact = prepareContact(row);
    if (!contact.ok) return contact;
    return { ok: true, value: { cnpj: cnpj.value, account: account.value, filledColumns, contact: contact.value } };
}

/** Mantém tudo da Conta existente, menos as colunas preenchidas. Sem `branches`, as Filiais não mudam. */
export function mergeImportedAccount(
    existing: Omit<NormalizedAccountData, 'branches'>,
    row: PreparedImportRow,
): NormalizedAccountData {
    const {
        name, cnpj, ie, segment, relationship_type, status, phone, zip, street, number,
        complement, neighborhood, city, state, payment_terms, tags, description,
    } = existing;
    return {
        name, cnpj, ie, segment, relationship_type, status, phone, zip, street, number,
        complement, neighborhood, city, state, payment_terms, tags, description,
        ...Object.fromEntries(row.filledColumns.map((column) => [column, row.account[column]])),
    };
}
