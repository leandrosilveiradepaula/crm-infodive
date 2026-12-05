export interface ColumnMapping {
    sku?: string;
    name?: string;
    cost?: string;
    description?: string;
    category?: string;
    subcategory?: string;
    quantity?: string;
}

export interface ParsedRow {
    sku: string;
    name: string;
    cost: number;
    description?: string;
    category?: string;
    subcategory?: string;
    quantity: number;
}

/**
 * Automatically detect columns based on header names
 */
export const detectColumns = (headers: string[]): ColumnMapping => {
    const mapping: ColumnMapping = {};

    headers.forEach((header) => {
        const lower = header.toLowerCase().trim();

        // SKU detection
        if (!mapping.sku && (
            lower.includes('sku') ||
            lower.includes('part') ||
            lower.includes('código') ||
            lower.includes('codigo') ||
            lower === 'pn'
        )) {
            mapping.sku = header;
        }

        // Name detection
        else if (!mapping.name && (
            lower.includes('name') ||
            lower.includes('nome') ||
            lower.includes('produto') ||
            lower.includes('product') ||
            lower.includes('descrição') ||
            lower.includes('descricao')
        )) {
            mapping.name = header;
        }

        // Cost detection
        else if (!mapping.cost && (
            lower.includes('cost') ||
            lower.includes('custo') ||
            lower.includes('preço') ||
            lower.includes('preco') ||
            lower.includes('price') ||
            lower.includes('valor')
        )) {
            mapping.cost = header;
        }

        // Description detection
        else if (!mapping.description && (
            lower.includes('desc') ||
            lower.includes('observ') ||
            lower.includes('obs')
        )) {
            mapping.description = header;
        }

        // Category detection
        else if (!mapping.category && (
            lower.includes('categ') ||
            lower.includes('tipo') ||
            lower.includes('family') ||
            lower.includes('família')
        )) {
            mapping.category = header;
        }

        // Quantity detection
        else if (!mapping.quantity && (
            lower.includes('qtd') ||
            lower.includes('quant') ||
            lower.includes('qty') ||
            lower.includes('amount')
        )) {
            mapping.quantity = header;
        }
    });

    return mapping;
};
