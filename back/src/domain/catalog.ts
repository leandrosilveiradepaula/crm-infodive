import { CrmApiError } from '../contracts/api-rpc';
import type { PriceListInput, PriceListPreviewRow } from '../contracts/price-list-import';
import type { Product } from '../contracts/product';

/** Positive decimal text -> integer cents, half up. No binary float parsing. */
export function unitCostCents(amount: string): bigint {
    if (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,4})?$/.test(amount)) throw new CrmApiError('CRM_VALIDATION', 'Custo unitário inválido.');
    const [whole, fraction = ''] = amount.split('.');
    const padded = fraction.padEnd(4, '0');
    const cents = BigInt(whole) * BigInt(100) + BigInt(padded.slice(0, 2)) + (padded[2] >= '5' ? BigInt(1) : BigInt(0));
    if (cents === BigInt(0)) throw new CrmApiError('CRM_VALIDATION', 'O custo deve ser de pelo menos um centavo após arredondamento.');
    return cents;
}

export function previewCatalogImport(input: PriceListInput, products: readonly Product[]): PriceListPreviewRow[] {
    const bySku = new Map(products.map(product => [product.sku.toLowerCase(), product]));
    const result = input.rows.map(row => {
        if (row.amount !== null) unitCostCents(row.amount);
        const existing = bySku.get(row.sku.toLowerCase());
        if (existing && existing.brand.toLowerCase() !== input.manufacturer.toLowerCase())
            throw new CrmApiError('CRM_VALIDATION', 'Um SKU existente pertence a outro fabricante. Revise a planilha.');
        if (!existing && !input.allowNew) throw new CrmApiError('CRM_VALIDATION', 'Um SKU não existe no catálogo. Cadastre-o ou autorize a criação de novos produtos.');
        return { ...row, product_id: existing?.id ?? null, catalog_name: existing?.name ?? null, disposition: existing ? 'existing' as const : 'create' as const };
    });
    if (products.length + result.filter(row => row.disposition === 'create').length > 1000)
        throw new CrmApiError('CRM_VALIDATION', 'A importação excederia o limite atual de 1.000 produtos no catálogo.');
    return result;
}
