export const MAX_ACCOUNT_IMPORT_ROWS = 1000;

export const CUSTOMER_IMPORT_FIELDS = [
    { key: 'name', label: 'Razão Social / Nome', required: true },
    { key: 'cnpj', label: 'CNPJ / CPF', required: false },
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

export interface ImportedCustomerContactPayload {
    name: string;
    email?: string;
    mobile_phone?: string;
    role?: string;
    is_primary: boolean;
}

export interface ImportedCustomerRowPayload {
    name: string;
    cnpj?: string;
    ie?: string;
    segment?: string;
    relationship_type?: string;
    zip?: string;
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    contacts?: ImportedCustomerContactPayload[];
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
): ImportedCustomerRowPayload[] {
    const headerIndexMap: Record<string, number> = {};
    headers.forEach((header, idx) => {
        if (headerIndexMap[header] === undefined) {
            headerIndexMap[header] = idx;
        }
    });

    const mapped: ImportedCustomerRowPayload[] = [];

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

        const item: ImportedCustomerRowPayload = {
            name,
            ...(cnpj ? { cnpj } : {}),
            ...(ie ? { ie } : {}),
            ...(segment ? { segment } : {}),
            relationship_type: relationshipType || 'Cliente',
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
                    is_primary: true,
                },
            ];
        }

        mapped.push(item);
    }

    return mapped;
}

const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAccountImportRow(
    item: unknown,
): { valid: true; account: Record<string, unknown> } | { valid: false; reason: string } {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return { valid: false, reason: 'Registro de conta inválido.' };
    }

    const record = item as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    if (!name) {
        return { valid: false, reason: 'Razão social / nome é obrigatório.' };
    }

    if (record.cnpj !== undefined && record.cnpj !== null && String(record.cnpj).trim() !== '') {
        const digits = String(record.cnpj).replace(/\D/g, '');
        if (digits.length !== 11 && digits.length !== 14) {
            return { valid: false, reason: 'CNPJ/CPF inválido (informe 11 ou 14 dígitos).' };
        }
    }

    if (record.state !== undefined && record.state !== null && String(record.state).trim() !== '') {
        const uf = String(record.state).trim();
        if (!/^[A-Za-z]{2}$/.test(uf)) {
            return { valid: false, reason: 'UF inválida (informe a sigla com 2 letras).' };
        }
    }

    if (record.contacts !== undefined) {
        if (!Array.isArray(record.contacts)) {
            return { valid: false, reason: 'Lista de contatos inválida.' };
        }
        for (const contact of record.contacts) {
            if (!contact || typeof contact !== 'object' || Array.isArray(contact)) {
                return { valid: false, reason: 'Dados de contato inválidos.' };
            }
            const email = (contact as Record<string, unknown>).email;
            if (typeof email === 'string' && email.trim() !== '' && !BASIC_EMAIL_RE.test(email.trim())) {
                return { valid: false, reason: 'E-mail de contato inválido.' };
            }
        }
    }

    return { valid: true, account: record };
}
