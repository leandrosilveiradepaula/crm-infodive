import { z } from 'zod';
import { validateProductMutation } from './product-mutation-validation';
import { validatePriceListInput, PRICE_LIST_LIMIT, type PriceListInput } from './price-list-import';

const text = (max: number) => z.string().trim().min(1).max(max);
const productFields = z.object({
    name: text(500).optional(), category: text(200).optional(), subcategory: z.string().max(200).nullable().optional(),
    brand: text(200).optional(), description: z.string().max(20000).nullable().optional(), sku: text(300).optional(),
    icon: z.string().max(100).nullable().optional(), show_sku_on_proposal: z.boolean().optional(),
}).strict();
export const productCreateSchema = productFields.refine(value => validateProductMutation(value, true) !== null);
export const productUpdateSchema = productFields.refine(value => validateProductMutation(value, false) !== null);
export type ProductFields = z.infer<typeof productFields>;
export const emptyCatalogArgsSchema = z.tuple([]);
export const catalogIdArgsSchema = z.tuple([z.uuid()]);
export const createProductArgsSchema = z.tuple([productCreateSchema]);
export const updateProductArgsSchema = z.tuple([z.uuid(), productUpdateSchema]);
const row = z.object({ sku: text(300), name: text(500), category: text(200), amount: z.string().nullable() }).strict();
export const priceListInputSchema = z.object({
    name: text(120), manufacturer: text(200), fileName: text(255), currency: z.enum(['BRL', 'USD']).nullable(),
    allowNew: z.boolean(), rows: z.array(row).min(1).max(PRICE_LIST_LIMIT, 'Máximo de 500 itens por importação.'),
}).strict().refine(value => validatePriceListInput(value) !== null, 'Dados da importação inválidos.');
export const priceListPreviewRowSchema = row.extend({ product_id: z.uuid().nullable(), catalog_name: z.string().nullable(), disposition: z.enum(['existing', 'create']) }).strict();
export const previewPriceListArgsSchema = z.tuple([priceListInputSchema]);
export const confirmPriceListArgsSchema = z.tuple([priceListInputSchema, z.array(priceListPreviewRowSchema).min(1).max(PRICE_LIST_LIMIT), z.uuid()]);
export function parsePriceListInput(value: unknown): PriceListInput {
    return priceListInputSchema.parse(value);
}
