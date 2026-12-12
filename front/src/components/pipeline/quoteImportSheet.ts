import { MAX_QUOTE_IMPORT_ROWS, type QuoteImportRow } from '@crm/back/contracts/quote-item-import';
import { detectColumns, findHeaderRow, LEGACY_XLS_UNSUPPORTED_ERROR, parseCSV, parseExcelLines, type ExcelCell, type ExcelLine } from '@/utils/excelParser';

export const QUOTE_FIELDS = [
    { key: 'sku', label: 'SKU' },
    { key: 'name', label: 'Nome' },
    { key: 'quantity', label: 'Quantidade' },
    { key: 'cost', label: 'Custo unitário' },
    { key: 'margin', label: 'Margem (%)' },
    { key: 'price', label: 'Preço unitário' },
    { key: 'exchange_rate', label: 'Câmbio' },
    { key: 'category', label: 'Categoria (hardware, software ou serviços)' },
] as const;

type QuoteField = (typeof QUOTE_FIELDS)[number]['key'];
/** Field -> zero-based spreadsheet column. */
export type QuoteMapping = Partial<Record<QuoteField, number>>;
export interface QuoteSheet {
    headers: string[];
    lines: ExcelLine[];
    mapping: QuoteMapping;
}

async function readLines(file: File): Promise<ExcelLine[]> {
    if (/\.xlsx$/i.test(file.name)) return parseExcelLines(file);
    if (/\.csv$/i.test(file.name)) {
        return (await parseCSV(file))
            .map((values, index) => ({ line: index + 1, values }))
            .filter(row => row.values.some(value => value !== ''));
    }
    throw new Error(/\.xls$/i.test(file.name) ? LEGACY_XLS_UNSUPPORTED_ERROR : 'Formato não suportado. Use arquivos .xlsx ou .csv.');
}

function detectMapping(headers: string[]): QuoteMapping {
    const find = (pattern: RegExp) => {
        const index = headers.findIndex(header => pattern.test(header));
        return index < 0 ? undefined : index;
    };
    const price = find(/venda|sale/i);
    const margin = find(/margem|margin/i);
    const exchange = find(/c[âa]mbio|exchange/i);
    const category = find(/categoria|category/i);
    // The shared detector would otherwise read the sale price as the cost.
    const detected = detectColumns(headers.map((header, index) => [price, margin, exchange, category].includes(index) ? '' : header));
    const column = (header?: string) => header ? headers.indexOf(header) : undefined;
    const mapping: QuoteMapping = {
        sku: column(detected.sku), name: column(detected.name), quantity: column(detected.quantity),
        cost: column(detected.cost), margin, price, exchange_rate: exchange, category,
    };
    return Object.fromEntries(Object.entries(mapping).filter(([, index]) => index !== undefined));
}

export async function readQuoteSheet(file: File): Promise<QuoteSheet> {
    const lines = await readLines(file);
    if (!lines.length) throw new Error('A planilha não tem linhas para importar.');
    const { index } = findHeaderRow(lines.map(row => row.values));
    const headers = Array.from(lines[index].values, value => String(value ?? '').trim());
    const data = lines.slice(index + 1);
    if (!data.length) throw new Error('A planilha não tem linhas para importar.');
    if (data.length > MAX_QUOTE_IMPORT_ROWS) {
        throw new Error('A planilha excede o limite de ' + MAX_QUOTE_IMPORT_ROWS.toLocaleString('pt-BR') + ' linhas.');
    }
    return { headers, lines: data, mapping: detectMapping(headers) };
}

/** Numeric cells drop binary floating point noise; text is sent as typed for the server to judge. */
function cellText(value: ExcelCell, field: QuoteField): string {
    if (typeof value === 'number') {
        const places = field === 'exchange_rate' ? 6 : 2;
        return String(field === 'quantity' ? value : Number(value.toFixed(places)));
    }
    return String(value ?? '').trim().slice(0, 1_000);
}

export function buildQuoteRows(sheet: QuoteSheet, mapping: QuoteMapping): QuoteImportRow[] {
    return sheet.lines.flatMap(({ line, values }) => {
        const read = (field: QuoteField) => {
            const column = mapping[field];
            return column === undefined ? '' : cellText(values[column], field);
        };
        const row = {
            line, sku: read('sku'), name: read('name'), quantity: read('quantity'), cost: read('cost'),
            margin: read('margin'), price: read('price'), exchange_rate: read('exchange_rate'),
            category: read('category'),
        };
        return QUOTE_FIELDS.some(field => row[field.key]) ? [row] : [];
    });
}
