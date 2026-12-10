
import type { CellValue } from 'exceljs';
import type { ColumnMapping, ParsedRow } from '@crm/back/contracts/excel';
import { detectColumns } from '@crm/back/contracts/excel';

export { detectColumns, type ColumnMapping, type ParsedRow };

export type ExcelCell = string | number | boolean | null | undefined;
export type ExcelRow = ExcelCell[];

export const LEGACY_XLS_UNSUPPORTED_ERROR =
    'Formato .xls legado não é suportado. Salve a planilha como .xlsx ou .csv e tente novamente.';

const readFileAsArrayBuffer = async (file: File): Promise<ArrayBuffer> => {
    if (typeof file.arrayBuffer === 'function') {
        return file.arrayBuffer();
    }

    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            if (e.target?.result instanceof ArrayBuffer) {
                resolve(e.target.result);
                return;
            }
            reject(new Error('Não foi possível ler o arquivo de planilha.'));
        };
        reader.onerror = () => reject(reader.error ?? new Error('Erro ao ler o arquivo de planilha.'));
        reader.readAsArrayBuffer(file);
    });
};

const normalizeCellValue = (value: CellValue): ExcelCell => {
    if (value === null || value === undefined) {
        return undefined;
    }

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return value;
    }

    if (value instanceof Date) {
        return value.toISOString();
    }

    if (typeof value === 'object') {
        if ('result' in value) {
            return normalizeCellValue(value.result as CellValue);
        }

        if ('richText' in value && Array.isArray(value.richText)) {
            return value.richText.map((part) => part.text ?? '').join('');
        }

        if ('text' in value && typeof value.text === 'string') {
            return value.text;
        }

        if ('error' in value) {
            return undefined;
        }
    }

    return String(value);
};

export interface ExcelLine {
    /** Row number as shown by the spreadsheet application. */
    line: number;
    values: ExcelRow;
}

/**
 * Parse Excel (.xlsx) file keeping each non-empty row's spreadsheet number
 */
export const parseExcelLines = async (file: File): Promise<ExcelLine[]> => {
    if (/\.xls$/i.test(file.name)) {
        throw new Error(LEGACY_XLS_UNSUPPORTED_ERROR);
    }

    if (!/\.xlsx$/i.test(file.name)) {
        throw new Error('Formato de planilha não suportado. Use arquivos .xlsx ou .csv.');
    }

    const { Workbook } = await import('exceljs');
    const workbook = new Workbook();
    const buffer = await readFileAsArrayBuffer(file);
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    const firstSheet = workbook.worksheets[0];
    if (!firstSheet) {
        return [];
    }

    const rows: ExcelLine[] = [];
    for (let rowIndex = 1; rowIndex <= firstSheet.rowCount; rowIndex += 1) {
        const row = firstSheet.getRow(rowIndex);
        const colCount = Math.max(row.cellCount, firstSheet.columnCount);
        const values: ExcelRow = [];

        for (let colIndex = 1; colIndex <= colCount; colIndex += 1) {
            values.push(normalizeCellValue(row.getCell(colIndex).value));
        }

        while (values.length > 0 && (values[values.length - 1] === undefined || values[values.length - 1] === null)) {
            values.pop();
        }

        if (values.length > 0) {
            rows.push({ line: rowIndex, values });
        }
    }

    return rows;
};

/**
 * Parse Excel (.xlsx) file and return rows as 2D array
 */
export const parseExcel = async (file: File): Promise<ExcelRow[]> =>
    (await parseExcelLines(file)).map(row => row.values);

/**
 * Parse CSV file and return rows as 2D array
 */
export const parseCSV = (file: File): Promise<string[][]> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const text = e.target?.result as string;
                const rows = text.split('\n').map(line =>
                    line.split(',').map(cell => cell.trim().replace(/^"|"$/g, ''))
                );
                resolve(rows);
            } catch (error) {
                reject(error);
            }
        };
        reader.onerror = reject;
        reader.readAsText(file);
    });
};



/**
 * Find the most likely header row by scoring rows based on known keywords
 */
export const findHeaderRow = (rows: unknown[][]): { headerRow: string[], index: number } => {
    let bestScore = 0;
    let bestIndex = 0;

    // Check first 20 rows
    const searchLimit = Math.min(rows.length, 20);

    for (let i = 0; i < searchLimit; i++) {
        const row = rows[i];
        if (!Array.isArray(row) || row.length === 0) continue;

        let score = 0;
        const rowStr = row.map(c => String(c).toLowerCase()).join(' ');

        // Keywords to look for
        if (rowStr.includes('sku') || rowStr.includes('part') || rowStr.includes('number') || rowStr.includes('pn')) score += 2;
        if (rowStr.includes('name') || rowStr.includes('nome') || rowStr.includes('descri') || rowStr.includes('product')) score += 2;
        if (rowStr.includes('price') || rowStr.includes('preço') || rowStr.includes('valor') || rowStr.includes('cost')) score += 2;
        if (rowStr.includes('qty') || rowStr.includes('qtd') || rowStr.includes('quant')) score += 2;

        if (score > bestScore) {
            bestScore = score;
            bestIndex = i;
        }
    }

    // Capture the best row
    if (bestScore > 0) {
        return {
            headerRow: rows[bestIndex].map(c => String(c)),
            index: bestIndex
        };
    }

    // Default to first row if no good match found
    return {
        headerRow: rows[0].map(c => String(c)),
        index: 0
    };
};


/**
 * Apply column mapping to rows and return parsed products
 */
export const applyMapping = (
    rows: unknown[][],
    mapping: ColumnMapping,
    headers: string[]
): ParsedRow[] => {
    // Create header index map
    const headerIndexMap: Record<string, number> = {};
    headers.forEach((h, i) => { headerIndexMap[h] = i; });

    // Parse each row (skip header row)
    return rows
        .map(row => {
            const sku = mapping.sku ? String(row[headerIndexMap[mapping.sku]] || '').trim() : '';
            const name = mapping.name ? String(row[headerIndexMap[mapping.name]] || '').trim() : '';
            const costStr = mapping.cost ? String(row[headerIndexMap[mapping.cost]] || '0') : '0';
            const qtyStr = mapping.quantity ? String(row[headerIndexMap[mapping.quantity]] || '1') : '1';

            // Parse cost - remove currency symbols and convert to number
            // Helper to parse localized numbers
            const parseNumber = (val: string): number => {
                let v = val.trim();
                if (!v) return 0;

                // Remove currency symbols and other non-numeric chars except . , -
                v = v.replace(/[^\d.,\-]/g, '');

                // Check for Brazilian format (1.234,56)
                // If it has both . and , and . comes before , -> Brazilian/European
                if (v.indexOf('.') !== -1 && v.indexOf(',') !== -1) {
                    if (v.indexOf('.') < v.lastIndexOf(',')) {
                        v = v.replace(/\./g, '').replace(',', '.');
                    } else {
                        // US format (1,234.56)
                        v = v.replace(/,/g, '');
                    }
                } else if (v.indexOf(',') !== -1) {
                    // Only comma -> decimal separator (common in BR)
                    v = v.replace(',', '.');
                }

                return parseFloat(v) || 0;
            };

            const cost = parseNumber(costStr);
            const quantity = Math.max(1, Math.round(parseNumber(qtyStr))); // Ensure at least 1, integer

            return {
                sku,
                name,
                cost,
                description: mapping.description ? String(row[headerIndexMap[mapping.description]] || '').trim() : undefined,
                category: mapping.category ? String(row[headerIndexMap[mapping.category]] || '').trim() : undefined,
                quantity
            };
        })
        .filter(row => {
            if (!row.name && !row.sku) return false;
            if (row.cost === 0 && !row.sku) return false;

            return true;
        });
};

/**
 * Validate that required columns are mapped
 */
export const validateMapping = (mapping: ColumnMapping): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];

    if (!mapping.sku) errors.push('SKU column is required');
    if (!mapping.name) errors.push('Product name column is required');
    if (!mapping.cost) errors.push('Cost/Price column is required');

    return {
        valid: errors.length === 0,
        errors
    };
};
