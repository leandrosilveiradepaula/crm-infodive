import type React from 'react';
import { toast } from 'sonner';
import type { Deal, DealProduct } from '@/types/deal';
import { updateDeal, updateDealProduct, bulkAddDealProducts } from '@/api-clients/pipeline';
import { calculateDealValue } from '@/utils/dealCalculations';
import { normalizeDealProductCurrencyFields } from '@crm/back/contracts/dealProductCurrencyPayload';
import type { ProductItem as ImportProductItem } from './ImportDealProductsModal';

interface ImportProductsHandlerParams {
    deal: Deal;
    setDeal: React.Dispatch<React.SetStateAction<Deal>>;
    targetImportProductId: string | null;
    onDone: () => void;
}

export function createDealProductsImportHandler({
    deal,
    setDeal,
    targetImportProductId,
    onDone,
}: ImportProductsHandlerParams) {
    return async (products: ImportProductItem[]) => {
        try {
            if (targetImportProductId && products.length > 0) {
                const updatedProduct = products[0];
                const currencyPayload = normalizeDealProductCurrencyFields(updatedProduct);
                const updatePayload = {
                    description: updatedProduct.description,
                    unit_price: updatedProduct.unit_price,
                    quantity: updatedProduct.quantity,
                    cost: updatedProduct.cost,
                    margin: updatedProduct.margin,
                    ...currencyPayload,
                };
                const optimisticUpdate = {
                    description: updatedProduct.description,
                    unit_price: updatedProduct.unit_price,
                    quantity: updatedProduct.quantity,
                    cost: updatedProduct.cost,
                    margin: updatedProduct.margin,
                    is_usd: currencyPayload.is_usd,
                    usd_cost: currencyPayload.usd_cost ?? undefined,
                    exchange_rate: currencyPayload.exchange_rate ?? undefined,
                    present_in_usd: currencyPayload.present_in_usd,
                };

                await updateDealProduct(targetImportProductId, updatePayload as Partial<DealProduct>);
                toast.success('Produto atualizado com sucesso!');

                setDeal((prev) => ({
                    ...prev,
                    deal_products: (prev.deal_products || []).map((p) =>
                        p.id === targetImportProductId
                            ? { ...p, ...optimisticUpdate, description: updatedProduct.description }
                            : p,
                    ),
                }));
                onDone();
                return;
            }

            const addedProducts = await bulkAddDealProducts(
                deal.id,
                products.map((p): Partial<DealProduct> => ({ ...p })),
            );
            if (addedProducts && addedProducts.length > 0) {
                toast.success(`${addedProducts.length} produtos importados!`);
                const allProducts = [...(deal.deal_products || []), ...addedProducts];
                const newTotalValue = calculateDealValue(allProducts);

                setDeal((prev) => ({
                    ...prev,
                    deal_products: allProducts,
                    value: newTotalValue,
                }));
                await updateDeal(deal.id, { value: newTotalValue });
            } else {
                toast.success('Importação concluída (nenhum item retornado).');
            }
            onDone();
        } catch (error) {
            toast.error(`Erro na importação: ${error instanceof Error ? error.message : 'Desconhecido'}`);
        }
    };
}
