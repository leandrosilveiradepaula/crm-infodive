import { CrmApiError } from '../contracts/api-rpc';
import { opportunityItemInputSchema } from '../contracts/opportunity-item';
import type { ItemCategory } from '../contracts/opportunity-item';
import type { QuoteImportRow } from '../contracts/quote-item-import';

function normalizeDecimal(raw: string, label: string): string | null {
    // Same spellings the current import reads: "R$ 1.234,56", "1,234.56" and "450,75".
    const value = raw.trim().replace(/^R\$\s*/, '');
    if (!value) return null;
    if (/^-?\d{1,3}(?:,\d{3})+\.\d+$/.test(value)) return value.replaceAll(',', '');
    if (/^-?\d{1,3}(?:\.\d{3})+,[0-9]+$/.test(value)) return value.replaceAll('.', '').replace(',', '.');
    if (/^-?\d+(?:[.,]\d+)?$/.test(value)) return value.replace(',', '.');
    throw new CrmApiError('CRM_VALIDATION', label + ' inválido.');
}

function parseTwoDecimals(raw: string, label: string): number | null {
    const value = normalizeDecimal(raw, label);
    if (value === null) return null;
    if (!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(value)) {
        throw new CrmApiError('CRM_VALIDATION', label + ' deve ter até duas casas decimais.');
    }
    const [whole, fraction = ''] = value.replace('-', '').split('.');
    const magnitude = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return value.startsWith('-') ? -magnitude : magnitude;
}

const CATEGORY_WORDS: Readonly<Record<string, ItemCategory>> = {
    hardware: 'hardware', software: 'software', 'serviço': 'services', 'serviços': 'services', servico: 'services', servicos: 'services', services: 'services',
};

/** A catalog Item takes the category of its Product; any other needs a valid one in the sheet. */
function itemCategory(raw: string, hasCatalogProduct: boolean): ItemCategory | null {
    if (hasCatalogProduct) return null;
    const category = CATEGORY_WORDS[raw.trim().toLowerCase()];
    if (!category) throw new CrmApiError('CRM_VALIDATION', 'Informe a categoria do Item: hardware, software ou serviços.');
    return category;
}

export function prepareQuoteItem(row: QuoteImportRow, productName?: string, hasCatalogProduct = false) {
    const sku = row.sku.trim();
    if (sku.length > 300) throw new CrmApiError('CRM_VALIDATION', 'O SKU deve ter até 300 caracteres.');
    const name = row.name.trim() || productName || sku;
    if (!name) throw new CrmApiError('CRM_VALIDATION', 'Informe o nome ou o SKU do Item.');
    const quantityText = normalizeDecimal(row.quantity, 'Quantidade');
    const quantity = quantityText === null ? 1 : Number(quantityText);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) {
        throw new CrmApiError('CRM_VALIDATION', 'A quantidade deve ser um inteiro entre 1 e 100.000.');
    }
    const margin = parseTwoDecimals(row.margin.trim().replace(/%$/, ''), 'Margem');
    if (margin !== null && margin >= 10_000) throw new CrmApiError('CRM_VALIDATION', 'A margem deve ser menor que 100%.');
    const parsed = opportunityItemInputSchema.safeParse({
        name,
        quantity,
        cost_cents: parseTwoDecimals(row.cost, 'Custo unitário'),
        margin_bps: margin,
        explicit_price_cents: parseTwoDecimals(row.price, 'Preço unitário'),
        exchange_rate: normalizeDecimal(row.exchange_rate, 'Câmbio'),
        pricing_model: 'one_time',
        is_optional: false,
        category: itemCategory(row.category, hasCatalogProduct),
        parent_id: null,
        distributor_id: null,
        is_bid: false,
        is_usd: false,
        usd_cost_cents: null,
        present_in_usd: false,
    });
    if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', 'Confira nome, custo, preço, margem e câmbio da linha.');
    return { item: parsed.data, sku: sku || null };
}
