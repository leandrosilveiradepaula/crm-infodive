import { createAdminClient } from '../lib/supabase/admin';
import { requirePermission } from '../lib/server-authorization';
import { requireAuditedAdminAction } from '../lib/admin-audit';
import {
    validatePriceListInput,
    validRequestId,
    type PriceListPreviewRow,
    type PriceListSummary,
    type PriceListItem,
} from '../contracts/price-list-import';
import { assembleSupplierCostReferences, SUPPLIER_BATCH_LIMIT } from '../contracts/supplier-cost-references';
import type { ColumnMapping, ParsedRow } from '../contracts/excel';

export type PriceList = PriceListSummary;
export interface PriceListTemplate {
    id: string;
    manufacturer: string;
    column_mapping: ColumnMapping;
}

const unavailable = 'Não foi possível consultar as tabelas de preço.';
const legacyDisabled = 'Utilize a nova importação com prévia e confirmação.';

function publicError(error: unknown) {
    const value = error as { message?: string; code?: string };
    const message = value?.message;
    const known: Record<string, string> = {
        CRM_PRICE_LIST_DUPLICATE_SKU: 'Há SKU duplicado na planilha.',
        CRM_PRICE_LIST_AMBIGUOUS_SKU: 'Há SKU ambíguo no catálogo. Corrija o cadastro antes da importação.',
        CRM_PRICE_LIST_MANUFACTURER_MISMATCH: 'Um SKU existente pertence a outro fabricante. Revise a planilha.',
        CRM_PRICE_LIST_MISSING_SKU: 'Um SKU não existe no catálogo. Cadastre-o ou autorize a criação de novos produtos.',
        CRM_PRICE_LIST_CATALOG_LIMIT: 'A importação excederia o limite atual de 1.000 produtos no catálogo.',
        CRM_PRICE_LIST_PREVIEW_STALE: 'O catálogo mudou desde a prévia. Gere uma nova prévia antes de confirmar.',
        CRM_PRICE_LIST_REQUEST_CONFLICT: 'A solicitação foi alterada. Gere uma nova prévia.',
        CRM_PRICE_LIST_INVALID: 'Dados da importação inválidos.',
        CRM_PRICE_LIST_INVALID_AMOUNT: 'Há custo unitário inválido.',
        CRM_PRICE_LIST_CURRENCY_MISMATCH: 'Informe moeda apenas quando houver custos. Use Apenas cadastro para tabelas sem custos.',
        CRM_PRICE_LIST_FORBIDDEN: 'Você não tem permissão para importar tabelas de preço.',
    };
    if (message && Object.prototype.hasOwnProperty.call(known, message)) return known[message];
    if (value?.code === '23505') {
        return 'Não foi possível registrar um SKU. Revise a planilha e o catálogo; nenhum item foi importado.';
    }
    if (value?.code === '55P03' || value?.code === '40001') {
        return 'O catálogo está sendo alterado. Tente novamente após gerar uma nova prévia.';
    }
    return 'Não foi possível confirmar a operação. Consulte o histórico ou tente novamente com a mesma prévia.';
}

export async function getPriceLists() {
    try {
        const { organizationId } = await requirePermission('products:edit');
        const db = createAdminClient();
        const { data, count, error } = await db
            .from('crm_price_list_batches')
            .select('id,name,manufacturer,file_name,currency,uploaded_at,total_products,created_products', {
                count: 'exact',
            })
            .eq('organization_id', organizationId)
            .order('uploaded_at', { ascending: false })
            .order('id')
            .limit(100);
        if (error || !data || count === null || data.length !== Math.min(count, 100)) {
            throw new Error('CRM_PRICE_LIST_READ');
        }
        return { success: true as const, data: data as PriceListSummary[], total: count };
    } catch {
        return { success: false as const, error: unavailable };
    }
}

export async function getPriceListItems(id: string) {
    try {
        const { organizationId } = await requirePermission('products:edit');
        if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
            throw new Error('CRM_PRICE_LIST_INVALID');
        }
        const db = createAdminClient();
        const batch = await db
            .from('crm_price_list_batches')
            .select('id,total_products')
            .eq('organization_id', organizationId)
            .eq('id', id)
            .maybeSingle();
        if (batch.error || !batch.data) throw new Error('CRM_PRICE_LIST_READ');
        const { data, count, error } = await db
            .from('crm_price_list_items')
            .select('sku,name,category,amount,product_id,disposition', { count: 'exact' })
            .eq('organization_id', organizationId)
            .eq('batch_id', id)
            .order('line_no')
            .limit(500);
        if (error || !data || count !== batch.data.total_products || data.length !== count) {
            throw new Error('CRM_PRICE_LIST_READ');
        }
        return { success: true as const, data: data as PriceListItem[] };
    } catch {
        return { success: false as const, error: unavailable };
    }
}

/** Same cost-access permission as supplier-list history; tenant and product
 * identity are checked before reading any supplier costs. */
export async function getSupplierCostReferences(productId: string) {
    try {
        const { organizationId } = await requirePermission('products:edit');
        if (
            typeof productId !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)
        ) {
            throw new Error('SUPPLIER_PRODUCT');
        }
        const db = createAdminClient();
        const product = await db
            .from('products')
            .select('id,organization_id')
            .eq('organization_id', organizationId)
            .eq('id', productId)
            .maybeSingle();
        if (
            product.error ||
            product.data?.id !== productId ||
            product.data.organization_id !== organizationId
        ) {
            throw new Error('SUPPLIER_PRODUCT');
        }
        const batches = await db
            .from('crm_price_list_batches')
            .select('id,organization_id,name,manufacturer,currency,uploaded_at', { count: 'exact' })
            .eq('organization_id', organizationId)
            .in('currency', ['BRL', 'USD'])
            .order('uploaded_at', { ascending: false })
            .order('id', { ascending: false })
            .limit(SUPPLIER_BATCH_LIMIT);
        if (
            batches.error ||
            !batches.data ||
            batches.count === null ||
            batches.data.length !== Math.min(batches.count, SUPPLIER_BATCH_LIMIT) ||
            batches.data.some((batch) => batch.organization_id !== organizationId)
        ) {
            throw new Error('SUPPLIER_READ');
        }
        if (!batches.data.length) {
            return {
                success: true as const,
                data: [],
                matched: 0,
                scanned: 0,
                total: batches.count,
            };
        }
        const items = await db
            .from('crm_price_list_items')
            .select('batch_id,organization_id,product_id,amount', { count: 'exact' })
            .eq('organization_id', organizationId)
            .eq('product_id', productId)
            .in(
                'batch_id',
                batches.data.map((batch) => batch.id),
            )
            .not('amount', 'is', null)
            .limit(SUPPLIER_BATCH_LIMIT);
        if (items.error || !items.data || items.count !== items.data.length) {
            throw new Error('SUPPLIER_READ');
        }
        const projection = assembleSupplierCostReferences(
            organizationId,
            productId,
            batches.data,
            items.data,
        );
        return {
            success: true as const,
            data: projection.references,
            matched: projection.matched,
            scanned: batches.data.length,
            total: batches.count,
        };
    } catch {
        return {
            success: false as const,
            error: 'Não foi possível consultar as referências de custo.',
        };
    }
}

export async function previewPriceListAction(input: unknown) {
    try {
        const { organizationId, userId } = await requirePermission('products:edit');
        const valid = validatePriceListInput(input);
        if (!valid) return { success: false as const, error: 'Dados da importação inválidos.' };
        if (valid.allowNew) await requirePermission('products:create');
        const { data, error } = await createAdminClient().rpc('crm_preview_price_list', {
            p_org: organizationId,
            p_actor: userId,
            p_input: valid,
        });
        if (error) throw error;
        if (
            !Array.isArray(data) ||
            data.length !== valid.rows.length ||
            data.some(
                (v, i) =>
                    v?.sku !== valid.rows[i].sku ||
                    v?.amount !== valid.rows[i].amount ||
                    typeof v?.disposition !== 'string' ||
                    !['existing', 'create'].includes(v.disposition),
            )
        ) {
            throw new Error('CRM_PRICE_LIST_READ');
        }
        return { success: true as const, data: data as PriceListPreviewRow[] };
    } catch (error) {
        return { success: false as const, error: publicError(error) };
    }
}

export async function confirmPriceListAction(input: unknown, expected: unknown, requestId: unknown) {
    try {
        const { organizationId, userId } = await requireAuditedAdminAction('products.pricelist.update');
        const valid = validatePriceListInput(input);
        if (
            !valid ||
            !validRequestId(requestId) ||
            !Array.isArray(expected) ||
            expected.length !== valid.rows.length ||
            new TextEncoder().encode(JSON.stringify(expected)).length > 450000
        ) {
            return { success: false as const, error: 'Prévia inválida. Gere uma nova prévia.' };
        }
        if (valid.allowNew) await requirePermission('products:create');
        const { data, error } = await createAdminClient().rpc('crm_import_price_list', {
            p_org: organizationId,
            p_actor: userId,
            p_request: requestId,
            p_input: valid,
            p_expected: expected,
        });
        if (error) throw error;
        if (
            data?.success !== true ||
            typeof data.id !== 'string' ||
            data.total !== valid.rows.length ||
            typeof data.created !== 'number' ||
            !Number.isInteger(data.created) ||
            data.created < 0 ||
            data.created > data.total
        ) {
            throw new Error('CRM_PRICE_LIST_RECEIPT');
        }
        return {
            success: true as const,
            id: data.id as string,
            total: data.total as number,
            created: data.created as number,
        };
    } catch (error) {
        return { success: false as const, error: publicError(error) };
    }
}

// These disconnected legacy entrypoints lacked a currency, an atomic receipt,
// and an immutable history contract. Keep them fail-closed, including direct calls
// from stale clients; no attempt to query non-existent legacy tables.
export async function importPriceListAction(
    _name: string,
    _manufacturer: string,
    _fileName: string,
    _products: ParsedRow[],
) {
    void _name;
    void _manufacturer;
    void _fileName;
    void _products;
    try {
        await requirePermission('products:edit');
    } catch {
        return { success: false as const, error: legacyDisabled };
    }
    return { success: false as const, error: legacyDisabled };
}

export async function saveTemplateAction(_manufacturer: string, _mapping: ColumnMapping) {
    void _manufacturer;
    void _mapping;
    try {
        await requirePermission('products:edit');
    } catch {
        return { success: false as const, error: legacyDisabled };
    }
    return { success: false as const, error: legacyDisabled };
}

export async function getTemplateAction(_manufacturer: string) {
    void _manufacturer;
    try {
        await requirePermission('products:edit');
    } catch {
        return { success: false as const, error: legacyDisabled };
    }
    return { success: false as const, error: legacyDisabled };
}

export async function deletePriceListAction(_id: string) {
    void _id;
    try {
        await requirePermission('products:delete');
    } catch {
        return { success: false as const, error: 'Operação não permitida.' };
    }
    return {
        success: false as const,
        error: 'O histórico de importações é preservado e não pode ser excluído.',
    };
}
