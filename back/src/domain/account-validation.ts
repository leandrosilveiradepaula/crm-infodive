import { onlyDigits } from '../contracts/string-utils';

export type ValidationResult<T> =
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly reason: string };

export const VALID_BRAZILIAN_STATES = new Set([
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
    'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

/** Conjunto fechado de campos de faturamento editáveis por Operações (FR-3 / FR-5). */
export const ACCOUNT_BILLING_FIELDS = [
    'cnpj',
    'ie',
    'zip',
    'street',
    'number',
    'complement',
    'neighborhood',
    'city',
    'state',
    'payment_terms',
] as const;

export type AccountBillingField = (typeof ACCOUNT_BILLING_FIELDS)[number];

const CNPJ_FIRST_WEIGHTS = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_SECOND_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

function computeCnpjDigit(digits: string, weights: readonly number[]): number {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) {
        sum += Number(digits[i]) * weights[i];
    }
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
}

/**
 * Normaliza e valida um CNPJ brasileiro (14 dígitos + dígitos verificadores).
 * Valor vazio/nulo é aceito como ausência opcional (`null`).
 */
export function normalizeAndValidateCnpj(value: string | null | undefined): ValidationResult<string | null> {
    if (value === null || value === undefined || value.trim() === '') {
        return { ok: true, value: null };
    }
    const digits = onlyDigits(value);
    if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) {
        return { ok: false, reason: 'CNPJ inválido. Informe um CNPJ com 14 dígitos válidos.' };
    }
    const firstDigit = computeCnpjDigit(digits, CNPJ_FIRST_WEIGHTS);
    const secondDigit = computeCnpjDigit(digits, CNPJ_SECOND_WEIGHTS);
    if (Number(digits[12]) !== firstDigit || Number(digits[13]) !== secondDigit) {
        return { ok: false, reason: 'CNPJ inválido. Confira os dígitos verificadores.' };
    }
    const formatted = digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    return { ok: true, value: formatted };
}

/**
 * Normaliza e valida um CEP brasileiro (8 dígitos, formato canônico `00000-000`).
 * Valor vazio/nulo é aceito como ausência opcional (`null`).
 */
export function normalizeAndValidateCep(value: string | null | undefined): ValidationResult<string | null> {
    if (value === null || value === undefined || value.trim() === '') {
        return { ok: true, value: null };
    }
    const digits = onlyDigits(value);
    if (digits.length !== 8 || digits === '00000000') {
        return { ok: false, reason: 'CEP inválido. Informe um CEP com 8 dígitos.' };
    }
    return { ok: true, value: digits.replace(/^(\d{5})(\d{3})$/, '$1-$2') };
}

/**
 * Normaliza e valida um telefone brasileiro (10 dígitos fixo ou 11 dígitos celular com dígito 9).
 * Remove código de país `55` quando presente em entradas de 12 ou 13 dígitos.
 * Valor vazio/nulo é aceito como ausência opcional (`null`).
 */
export function normalizeAndValidatePhone(value: string | null | undefined): ValidationResult<string | null> {
    if (value === null || value === undefined || value.trim() === '') {
        return { ok: true, value: null };
    }
    let digits = onlyDigits(value);
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2);
    }
    if (digits.length !== 10 && digits.length !== 11) {
        return { ok: false, reason: 'Telefone inválido. Informe DDD e número com 10 ou 11 dígitos.' };
    }
    const ddd = digits.slice(0, 2);
    if (ddd[0] === '0' || ddd[1] === '0') {
        return { ok: false, reason: 'Telefone inválido. Informe um DDD brasileiro válido.' };
    }
    const subscriber = digits.slice(2);
    if (/^(\d)\1+$/.test(subscriber)) {
        return { ok: false, reason: 'Telefone inválido. Informe um número válido.' };
    }
    if (digits.length === 11 && subscriber[0] !== '9') {
        return { ok: false, reason: 'Telefone celular inválido. Números de 11 dígitos devem iniciar com 9.' };
    }
    const formatted = digits.length === 11
        ? digits.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3')
        : digits.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3');
    return { ok: true, value: formatted };
}

/**
 * Normaliza e valida a sigla UF brasileira (2 letras maiúsculas ou vazio).
 */
export function normalizeAndValidateState(value: string | null | undefined): ValidationResult<string> {
    if (value === null || value === undefined || value.trim() === '') {
        return { ok: true, value: '' };
    }
    const normalized = value.trim().toUpperCase();
    if (!VALID_BRAZILIAN_STATES.has(normalized)) {
        return { ok: false, reason: 'UF inválida. Informe uma sigla de estado brasileiro.' };
    }
    return { ok: true, value: normalized };
}

export function normalizeTags(tags: readonly string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of tags) {
        const cleaned = raw.trim();
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(cleaned);
    }
    return result;
}

export interface NormalizedBranchData {
    readonly id?: string;
    readonly name: string;
    readonly cnpj: string | null;
    readonly ie: string;
    readonly phone: string | null;
    readonly zip: string | null;
    readonly street: string;
    readonly number: string;
    readonly complement: string;
    readonly neighborhood: string;
    readonly city: string;
    readonly state: string;
    readonly payment_terms: string;
}

export interface NormalizedAccountData {
    readonly name: string;
    readonly cnpj: string | null;
    readonly ie: string;
    readonly segment: string;
    readonly relationship_type: 'Cliente' | 'Parceiro' | 'Fornecedor' | 'Distribuidor' | 'Fabricante' | 'Outro';
    readonly status: 'Ativo' | 'Inativo';
    readonly phone: string | null;
    readonly zip: string | null;
    readonly street: string;
    readonly number: string;
    readonly complement: string;
    readonly neighborhood: string;
    readonly city: string;
    readonly state: string;
    readonly payment_terms: string;
    readonly tags: string[];
    readonly description: string;
    readonly branches?: readonly NormalizedBranchData[];
}

export interface NormalizedBillingData {
    readonly cnpj: string | null;
    readonly ie: string;
    readonly zip: string | null;
    readonly street: string;
    readonly number: string;
    readonly complement: string;
    readonly neighborhood: string;
    readonly city: string;
    readonly state: string;
    readonly payment_terms: string;
}

export interface RawBillingFields {
    readonly cnpj?: string | null;
    readonly ie?: string;
    readonly zip?: string | null;
    readonly street?: string;
    readonly number?: string;
    readonly complement?: string;
    readonly neighborhood?: string;
    readonly city?: string;
    readonly state?: string;
    readonly payment_terms?: string;
}

export function normalizeBillingFields(raw: RawBillingFields, contextLabel = ''): ValidationResult<NormalizedBillingData> {
    const prefix = contextLabel ? `${contextLabel}: ` : '';
    const cnpj = normalizeAndValidateCnpj(raw.cnpj);
    if (!cnpj.ok) return { ok: false, reason: `${prefix}${cnpj.reason}` };
    const zip = normalizeAndValidateCep(raw.zip);
    if (!zip.ok) return { ok: false, reason: `${prefix}${zip.reason}` };
    const state = normalizeAndValidateState(raw.state);
    if (!state.ok) return { ok: false, reason: `${prefix}${state.reason}` };
    return {
        ok: true,
        value: {
            cnpj: cnpj.value,
            ie: (raw.ie ?? '').trim(),
            zip: zip.value,
            street: (raw.street ?? '').trim(),
            number: (raw.number ?? '').trim(),
            complement: (raw.complement ?? '').trim(),
            neighborhood: (raw.neighborhood ?? '').trim(),
            city: (raw.city ?? '').trim(),
            state: state.value,
            payment_terms: (raw.payment_terms ?? '').trim(),
        },
    };
}

export function normalizeBranchFields(
    raw: RawBillingFields & { readonly id?: string; readonly name: string; readonly phone?: string | null },
    index: number,
): ValidationResult<NormalizedBranchData> {
    const label = `Filial ${index + 1}`;
    const name = raw.name.trim();
    if (!name || name.length > 200) {
        return { ok: false, reason: `${label}: informe o nome da filial.` };
    }
    const billing = normalizeBillingFields(raw, label);
    if (!billing.ok) return billing;
    const phone = normalizeAndValidatePhone(raw.phone);
    if (!phone.ok) return { ok: false, reason: `${label}: ${phone.reason}` };
    return {
        ok: true,
        value: {
            ...(raw.id ? { id: raw.id } : {}),
            name,
            phone: phone.value,
            ...billing.value,
        },
    };
}

export function normalizeAccountFields(raw: RawBillingFields & {
    readonly name: string;
    readonly segment: string;
    readonly relationship_type: 'Cliente' | 'Parceiro' | 'Fornecedor' | 'Distribuidor' | 'Fabricante' | 'Outro';
    readonly status: 'Ativo' | 'Inativo';
    readonly phone?: string | null;
    readonly tags: readonly string[];
    readonly description: string;
    readonly branches?: ReadonlyArray<RawBillingFields & { readonly id?: string; readonly name: string; readonly phone?: string | null }>;
}): ValidationResult<NormalizedAccountData> {
    const name = raw.name.trim();
    if (!name || name.length > 200) {
        return { ok: false, reason: 'Informe o nome da Conta.' };
    }
    const billing = normalizeBillingFields(raw);
    if (!billing.ok) return billing;
    const phone = normalizeAndValidatePhone(raw.phone);
    if (!phone.ok) return phone;

    let branches: NormalizedBranchData[] | undefined;
    if (raw.branches !== undefined) {
        branches = [];
        const seenCnpjs = new Set<string>();
        const seenIds = new Set<string>();
        for (let i = 0; i < raw.branches.length; i += 1) {
            const normalized = normalizeBranchFields(raw.branches[i], i);
            if (!normalized.ok) return normalized;
            if (normalized.value.id) {
                if (seenIds.has(normalized.value.id)) {
                    return { ok: false, reason: 'Filial duplicada na mesma solicitação.' };
                }
                seenIds.add(normalized.value.id);
            }
            if (normalized.value.cnpj) {
                if (seenCnpjs.has(normalized.value.cnpj)) {
                    return { ok: false, reason: 'Duas filiais não podem usar o mesmo CNPJ.' };
                }
                seenCnpjs.add(normalized.value.cnpj);
            }
            branches.push(normalized.value);
        }
    }

    return {
        ok: true,
        value: {
            name,
            segment: raw.segment.trim() || 'Geral',
            relationship_type: raw.relationship_type,
            status: raw.status,
            phone: phone.value,
            tags: normalizeTags(raw.tags),
            description: raw.description.trim(),
            ...billing.value,
            ...(branches !== undefined ? { branches } : {}),
        },
    };
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

/**
 * Confere se uma atualização completa enviada por Operações tenta alterar campos
 * fora de faturamento ou criar/remover/renomear filiais (FR-3 / FR-5).
 */
export function hasNonBillingAccountMutation(
    existing: {
        readonly name: string;
        readonly segment: string;
        readonly relationship_type: string;
        readonly status: string;
        readonly phone: string | null;
        readonly tags: readonly string[];
        readonly description: string;
    },
    existingBranches: ReadonlyArray<{ readonly id: string; readonly name: string; readonly phone: string | null }>,
    proposed: NormalizedAccountData,
): boolean {
    if (
        existing.name !== proposed.name
        || existing.segment !== proposed.segment
        || existing.relationship_type !== proposed.relationship_type
        || existing.status !== proposed.status
        || existing.phone !== proposed.phone
        || existing.description !== proposed.description
        || !sameStringArray(existing.tags, proposed.tags)
    ) {
        return true;
    }

    if (proposed.branches === undefined) {
        return false;
    }

    if (proposed.branches.length !== existingBranches.length) {
        return true;
    }

    const byId = new Map(existingBranches.map((branch) => [branch.id, branch]));
    for (const branch of proposed.branches) {
        if (!branch.id) return true;
        const current = byId.get(branch.id);
        if (!current) return true;
        if (current.name !== branch.name || current.phone !== branch.phone) {
            return true;
        }
    }
    return false;
}
