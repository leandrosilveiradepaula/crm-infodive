import { z } from 'zod';

export const MAX_ACCOUNT_IMPORT_ROWS = 1000;

export const CUSTOMER_IMPORT_FIELDS = [
    { key: 'name', label: 'Razão Social / Nome', required: true },
    { key: 'cnpj', label: 'CNPJ', required: true },
    { key: 'ie', label: 'Inscrição Estadual', required: false },
    { key: 'segment', label: 'Segmento', required: false },
    { key: 'relationship_type', label: 'Relacionamento', required: false },
    { key: 'zip', label: 'CEP', required: false },
    { key: 'street', label: 'Logradouro', required: false },
    { key: 'number', label: 'Número', required: false },
    { key: 'complement', label: 'Complemento', required: false },
    { key: 'neighborhood', label: 'Bairro', required: false },
    { key: 'city', label: 'Cidade', required: false },
    { key: 'state', label: 'UF', required: false },
    { key: 'contact_name', label: 'Contato — Nome', required: false },
    { key: 'contact_email', label: 'Contato — E-mail', required: false },
    { key: 'contact_mobile', label: 'Contato — Celular', required: false },
    { key: 'contact_role', label: 'Contato — Cargo', required: false },
] as const;

export type CustomerImportFieldKey = (typeof CUSTOMER_IMPORT_FIELDS)[number]['key'];
export type CustomerColumnMapping = Partial<Record<CustomerImportFieldKey, string>>;

// Limite de caracteres de uma célula do Excel; as regras de cada campo são conferidas linha a linha,
// para uma linha inválida não recusar o arquivo inteiro.
const cell = z.string().max(32767);

export const accountImportRowSchema = z.strictObject({
    name: cell,
    cnpj: cell.optional(),
    ie: cell.optional(),
    segment: cell.optional(),
    relationship_type: cell.optional(),
    zip: cell.optional(),
    street: cell.optional(),
    number: cell.optional(),
    complement: cell.optional(),
    neighborhood: cell.optional(),
    city: cell.optional(),
    state: cell.optional(),
    contacts: z.array(z.strictObject({
        name: cell,
        email: cell.optional(),
        mobile_phone: cell.optional(),
        role: cell.optional(),
    })).max(1).optional(),
});

export const accountImportInputSchema = z.strictObject({
    rows: z.array(accountImportRowSchema)
        .min(1, 'Lote de empresas inválido.')
        .max(MAX_ACCOUNT_IMPORT_ROWS, `A importação permite no máximo ${MAX_ACCOUNT_IMPORT_ROWS} contas por arquivo.`),
});
export const accountImportArgsSchema = z.tuple([accountImportInputSchema]);

export type AccountImportRow = z.infer<typeof accountImportRowSchema>;
export type AccountImportInput = z.infer<typeof accountImportInputSchema>;

export interface AccountImportReport {
    created: number;
    updated: number;
    failed: number;
    errors: string[];
}

const normalizeHeader = (header: string): string =>
    header
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

const FIELD_PATTERNS: ReadonlyArray<{ key: CustomerImportFieldKey; patterns: readonly string[] }> = [
    { key: 'contact_name', patterns: ['contato nome', 'nome contato', 'nome do contato', 'contact name', 'contato'] },
    { key: 'contact_email', patterns: ['contato email', 'email contato', 'contact email', 'e mail', 'email'] },
    { key: 'contact_mobile', patterns: ['contato celular', 'celular', 'whatsapp', 'telefone', 'fone', 'phone', 'mobile'] },
    { key: 'contact_role', patterns: ['cargo', 'funcao', 'contact role', 'role'] },
    { key: 'name', patterns: ['razao social', 'nome fantasia', 'nome da empresa', 'empresa', 'cliente', 'conta', 'nome', 'name', 'company'] },
    { key: 'cnpj', patterns: ['cnpj', 'cpf', 'documento', 'tax id'] },
    { key: 'ie', patterns: ['inscricao estadual', 'ie'] },
    { key: 'segment', patterns: ['segmento', 'setor', 'industria', 'segment'] },
    { key: 'relationship_type', patterns: ['relacionamento', 'tipo de conta', 'tipo', 'relationship'] },
    { key: 'zip', patterns: ['cep', 'codigo postal', 'zip'] },
    { key: 'street', patterns: ['logradouro', 'endereco', 'rua', 'street', 'address'] },
    { key: 'number', patterns: ['numero', 'num', 'number'] },
    { key: 'complement', patterns: ['complemento', 'complement'] },
    { key: 'neighborhood', patterns: ['bairro', 'neighborhood'] },
    { key: 'city', patterns: ['cidade', 'municipio', 'city'] },
    { key: 'state', patterns: ['uf', 'estado', 'state'] },
];

export function detectCustomerColumns(headers: readonly string[]): CustomerColumnMapping {
    const mapping: CustomerColumnMapping = {};
    const usedHeaders = new Set<string>();

    for (const { key, patterns } of FIELD_PATTERNS) {
        for (const pattern of patterns) {
            const match = headers.find((header) => {
                if (usedHeaders.has(header)) return false;
                const normalized = normalizeHeader(header);
                if (!normalized || normalized.length > 40 || /\d{4,}/.test(normalized)) return false;
                return normalized === pattern || normalized.includes(pattern);
            });
            if (match) {
                mapping[key] = match;
                usedHeaders.add(match);
                break;
            }
        }
    }

    return mapping;
}

export function findCustomerHeaderRow(rows: readonly unknown[][]): { headerRow: string[]; index: number } {
    const searchLimit = Math.min(rows.length - 1, 10);
    const firstRow = rows[0] ?? [];
    let bestScore = Object.keys(
        detectCustomerColumns(firstRow.map((cell) => String(cell ?? '').trim())),
    ).length;
    let bestIndex = 0;

    for (let i = 1; i < searchLimit; i++) {
        const row = rows[i];
        if (!Array.isArray(row) || row.length === 0) continue;
        const headers = row.map((cell) => String(cell ?? '').trim());
        const detected = detectCustomerColumns(headers);
        const score = Object.keys(detected).length;
        if (score >= 2 && score > bestScore) {
            bestScore = score;
            bestIndex = i;
        }
    }

    const chosen = rows[bestIndex] ?? [];
    return {
        headerRow: chosen.map((cell, idx) => {
            const text = String(cell ?? '').trim();
            return text || `Coluna ${idx + 1}`;
        }),
        index: bestIndex,
    };
}

function readMappedCell(
    row: readonly unknown[],
    headerIndexMap: Readonly<Record<string, number>>,
    headerName?: string,
): string {
    if (!headerName) return '';
    const idx = headerIndexMap[headerName];
    if (idx === undefined) return '';
    const value = row[idx];
    if (value === null || value === undefined) return '';
    return String(value).trim();
}

export function applyCustomerMapping(
    rows: readonly unknown[][],
    mapping: CustomerColumnMapping,
    headers: readonly string[],
): AccountImportRow[] {
    const headerIndexMap: Record<string, number> = {};
    headers.forEach((header, idx) => {
        if (headerIndexMap[header] === undefined) {
            headerIndexMap[header] = idx;
        }
    });

    const mapped: AccountImportRow[] = [];

    for (const row of rows) {
        if (!Array.isArray(row)) continue;
        const hasAnyValue = row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '');
        if (!hasAnyValue) continue;

        const name = readMappedCell(row, headerIndexMap, mapping.name);
        const cnpj = readMappedCell(row, headerIndexMap, mapping.cnpj);
        const ie = readMappedCell(row, headerIndexMap, mapping.ie);
        const segment = readMappedCell(row, headerIndexMap, mapping.segment);
        const relationshipType = readMappedCell(row, headerIndexMap, mapping.relationship_type);
        const zip = readMappedCell(row, headerIndexMap, mapping.zip);
        const street = readMappedCell(row, headerIndexMap, mapping.street);
        const number = readMappedCell(row, headerIndexMap, mapping.number);
        const complement = readMappedCell(row, headerIndexMap, mapping.complement);
        const neighborhood = readMappedCell(row, headerIndexMap, mapping.neighborhood);
        const city = readMappedCell(row, headerIndexMap, mapping.city);
        const state = readMappedCell(row, headerIndexMap, mapping.state).toUpperCase();

        const contactName = readMappedCell(row, headerIndexMap, mapping.contact_name);
        const contactEmail = readMappedCell(row, headerIndexMap, mapping.contact_email);
        const contactMobile = readMappedCell(row, headerIndexMap, mapping.contact_mobile);
        const contactRole = readMappedCell(row, headerIndexMap, mapping.contact_role);

        const item: AccountImportRow = {
            name,
            ...(cnpj ? { cnpj } : {}),
            ...(ie ? { ie } : {}),
            ...(segment ? { segment } : {}),
            ...(relationshipType ? { relationship_type: relationshipType } : {}),
            ...(zip ? { zip } : {}),
            ...(street ? { street } : {}),
            ...(number ? { number } : {}),
            ...(complement ? { complement } : {}),
            ...(neighborhood ? { neighborhood } : {}),
            ...(city ? { city } : {}),
            ...(state ? { state } : {}),
        };

        if (contactName || contactEmail || contactMobile || contactRole) {
            item.contacts = [
                {
                    name: contactName || 'Contato Principal',
                    ...(contactEmail ? { email: contactEmail } : {}),
                    ...(contactMobile ? { mobile_phone: contactMobile } : {}),
                    ...(contactRole ? { role: contactRole } : {}),
                },
            ];
        }

        mapped.push(item);
    }

    return mapped;
}
