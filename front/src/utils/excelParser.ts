
import type { ColumnMapping, ParsedRow } from '@crm/back/contracts/excel';
import { detectColumns } from '@crm/back/contracts/excel';

export { detectColumns, type ColumnMapping, type ParsedRow };

export type ExcelCell = string | number | boolean | null | undefined;
export type ExcelRow = ExcelCell[];

/**
 * Parse Excel file and return rows as 2D array
 */
export const parseExcel = async (file: File): Promise<ExcelRow[]> => {
    // Dynamic import to avoid build errors if package is missing
    let XLSX;
    try {
        XLSX = await import('xlsx');
    } catch {
        throw new Error('Biblioteca XLSX não encontrada. Por favor, instale com "npm install xlsx"');
    }

    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target?.result as ArrayBuffer);
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
                resolve(rows as ExcelRow[]);
            } catch (error) {
                reject(error);
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
};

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
