import React, { useState } from 'react';
import { Package, Plus, Trash2, FileSpreadsheet, X } from 'lucide-react';
import { DndContext, closestCenter, type DragEndEvent, useSensor, useSensors, PointerSensor, KeyboardSensor } from '@dnd-kit/core';
import { arrayMove, SortableContext, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Button } from '@/components/ui/button';
import { TabsContent } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { ProductSearch } from './ProductSearch';
import { SortableProductRow, type ProductItem } from './SortableProductRow';
import type { Deal, DealProduct } from '@/types/deal';
import { updateDeal, reorderDealProducts, removeDealProduct, updateDealProduct, bulkAddDealProducts } from '@/api-clients/pipeline';
import { ImportDealProductsModal } from './ImportDealProductsModal';
import { calculateDealValue } from '@/utils/dealCalculations';
import { sortProductsHierarchically } from '@/utils/productSorting';
import { normalizePricingModel } from './product-row/pricingModel';
import { normalizeDealProductCurrencyFields } from '@crm/back/contracts/dealProductCurrencyPayload';
import { applyCurrencyPricingEdit, isCurrencyPricingField } from './product-row/currencyPricingEdit';
import { applyDealProductFieldUpdate, type DistributorAccountLike } from '@/utils/productFinancialCalculations';
import { DealCatalogProductBanner, type CatalogProductOption } from './DealCatalogProductBanner';
import { DealProductsFooter } from './DealProductsFooter';
import { createDealProductsImportHandler } from './useDealProductsImport';

interface DealProductsTabProps {
    deal: Deal;
    setDeal: React.Dispatch<React.SetStateAction<Deal>>;
    isEditing: boolean;
    setIsEditing: (value: boolean) => void;
    distributors?: DistributorAccountLike[];
    isLoading?: boolean;
}

export function DealProductsTab({
    deal,
    setDeal,
    isEditing,
    setIsEditing,
    distributors = [],
}: DealProductsTabProps) {
    const [selectedProducts, setSelectedProducts] = useState<Set<string>>(new Set());
    const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
    const [showProductSearch, setShowProductSearch] = useState(false);
    const [selectedCatalogProduct, setSelectedCatalogProduct] = useState<CatalogProductOption | null>(null);
    const [newProductQuantity, setNewProductQuantity] = useState(1);
    const [showImportModal, setShowImportModal] = useState(false);
    const [targetImportProductId, setTargetImportProductId] = useState<string | null>(null);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const toggleProductExpansion = (productId: string) => {
        const next = new Set(expandedProducts);
        if (next.has(productId)) next.delete(productId);
        else next.add(productId);
        setExpandedProducts(next);
    };

    const toggleSelectProduct = (productId: string) => {
        const next = new Set(selectedProducts);
        if (next.has(productId)) next.delete(productId);
        else next.add(productId);
        setSelectedProducts(next);
    };

    const handleDragEnd = async (event: DragEndEvent) => {
        const { active, over } = event;
        if (over && active.id !== over.id) {
            const products = deal.deal_products || [];
            const oldIndex = products.findIndex((p) => p.id === active.id);
            const newIndex = products.findIndex((p) => p.id === over.id);

            const newProducts = arrayMove(products, oldIndex, newIndex).map((p, idx) => ({
                ...p,
                display_order: idx,
            }));
            const sortedProducts = sortProductsHierarchically(newProducts);
            setDeal((prev) => ({ ...prev, deal_products: sortedProducts }));

            try {
                await reorderDealProducts(newProducts.map((p) => ({ id: p.id, display_order: p.display_order })));
            } catch {
                toast.error('Erro ao salvar nova ordem');
            }
        }
    };

    const handleRemoveProduct = async (id: string) => {
        if (confirm('Tem certeza que deseja remover este produto?')) {
            const newProducts = (deal.deal_products || []).filter((p) => p.id !== id);
            const newTotalValue = calculateDealValue(newProducts);

            setDeal((prev) => ({ ...prev, deal_products: newProducts, value: newTotalValue }));
            await removeDealProduct(id);
            await updateDeal(deal.id, { value: newTotalValue });
            toast.success('Produto removido');
        }
    };

    const handleBulkDelete = async () => {
        if (!confirm(`Excluir ${selectedProducts.size} produtos selecionados?`)) return;

        const keeping = (deal.deal_products || []).filter((p) => !selectedProducts.has(p.id));
        const newTotalValue = calculateDealValue(keeping);
        setDeal((prev) => ({ ...prev, deal_products: keeping, value: newTotalValue }));

        for (const id of selectedProducts) {
            await removeDealProduct(id);
        }

        await updateDeal(deal.id, { value: newTotalValue });
        setSelectedProducts(new Set());
        toast.success('Produtos excluídos com sucesso');
    };

    const handleAddProduct = () => {
        setShowProductSearch(!showProductSearch);
        setSelectedCatalogProduct(null);
        setNewProductQuantity(1);
    };

    const handleConfirmAddProduct = async () => {
        if (!selectedCatalogProduct) return;

        const newProduct = {
            deal_id: deal.id,
            product_id: selectedCatalogProduct.id,
            name: selectedCatalogProduct.name,
            sku: selectedCatalogProduct.sku,
            description: selectedCatalogProduct.description,
            unit_price: selectedCatalogProduct.price || 0,
            quantity: newProductQuantity,
            cost: selectedCatalogProduct.cost || 0,
            margin: selectedCatalogProduct.margin || 0,
            category: selectedCatalogProduct.category || '',
            subcategory: selectedCatalogProduct.subcategory || '',
            duration: selectedCatalogProduct.duration,
            duration_unit: selectedCatalogProduct.duration_unit,
            show_sku_on_proposal: selectedCatalogProduct.show_sku_on_proposal,
            pricing_model: normalizePricingModel(selectedCatalogProduct.pricing_model),
            present_in_usd: false,
            display_order: deal.deal_products?.length || 0,
        };

        try {
            const result = await bulkAddDealProducts(deal.id, [newProduct]);
            if (result && result.length > 0) {
                const updatedProducts = [...(deal.deal_products || []), result[0]];
                const newTotal = calculateDealValue(updatedProducts);

                setDeal((prev) => ({ ...prev, deal_products: updatedProducts, value: newTotal }));
                await updateDeal(deal.id, { value: newTotal });

                toast.success('Produto adicionado!');
                setShowProductSearch(false);
                setSelectedCatalogProduct(null);
            }
        } catch {
            toast.error('Erro ao adicionar produto');
        }
    };

    const handleUpdateProduct = async (id: string, field: keyof ProductItem, value: unknown) => {
        const current = deal.deal_products?.find((p) => p.id === id);
        if (!current) return;

        const fieldName = String(field);
        const currencyEdit = isCurrencyPricingField(fieldName)
            ? applyCurrencyPricingEdit(current, fieldName, value)
            : null;
        if (currencyEdit && !currencyEdit.ok) {
            toast.error(currencyEdit.error);
            return;
        }

        const updatedProducts = (deal.deal_products || []).map((p) => {
            if (p.id !== id) return p;
            if (currencyEdit?.ok) return currencyEdit.product;
            return applyDealProductFieldUpdate(p, fieldName, value);
        });

        const newTotalValue = calculateDealValue(updatedProducts);
        setDeal((prev) => ({ ...prev, deal_products: updatedProducts, value: newTotalValue }));

        try {
            const productToUpdate = updatedProducts.find((p) => p.id === id);
            if (productToUpdate) {
                const payload = {
                    [fieldName]: value,
                    unit_price: productToUpdate.unit_price,
                    cost: productToUpdate.cost,
                    margin: productToUpdate.margin,
                    is_optional: productToUpdate.is_optional,
                    ...normalizeDealProductCurrencyFields(productToUpdate),
                } as Partial<DealProduct>;
                await updateDealProduct(id, payload);
                await updateDeal(deal.id, { value: newTotalValue });
            }
        } catch {
            toast.error('Erro ao atualizar produto');
        }
    };

    const handleLinkProduct = async (childId: string, parentId: string) => {
        const updatedProducts = (deal.deal_products || []).map((p) =>
            p.id === childId ? { ...p, parent_id: parentId } : p,
        );
        const sortedProducts = sortProductsHierarchically(updatedProducts);
        const newTotalValue = calculateDealValue(sortedProducts);

        setDeal((prev) => ({ ...prev, deal_products: sortedProducts, value: newTotalValue }));
        await updateDealProduct(childId, { parent_id: parentId });
        await updateDeal(deal.id, { value: newTotalValue });
        toast.success('Item vinculado com sucesso');
    };

    const handleUnlinkProduct = async (childId: string) => {
        const updatedProducts = (deal.deal_products || []).map((p) =>
            p.id === childId ? { ...p, parent_id: null } : p,
        );
        const sortedProducts = sortProductsHierarchically(updatedProducts);
        const newTotalValue = calculateDealValue(sortedProducts);

        setDeal((prev) => ({ ...prev, deal_products: sortedProducts, value: newTotalValue }));
        await updateDealProduct(childId, { parent_id: null });
        await updateDeal(deal.id, { value: newTotalValue });
        toast.success('Item desvinculado');
    };

    const handleImportProducts = createDealProductsImportHandler({
        deal,
        setDeal,
        targetImportProductId,
        onDone: () => {
            setShowImportModal(false);
            setTargetImportProductId(null);
        },
    });

    const dealProducts = deal.deal_products || [];

    return (
        <TabsContent value="products" tabIndex={0} className="ds-deal-content-scroll mt-0 flex flex-col flex-1 min-h-0 min-w-0 w-full overflow-y-auto overflow-x-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <div className="flex shrink-0 flex-wrap justify-between items-center gap-3 mb-6">
                <div className="flex-1">
                    <h2 className="text-section-title font-bold text-foreground">Produtos &amp; Serviços</h2>
                    <p className="text-body-ui text-muted-foreground">Gerencie o escopo desta oportunidade</p>
                </div>
                <div className="flex min-w-0 flex-wrap gap-3 items-center">
                    {selectedProducts.size > 0 && (
                        <Button
                            variant="destructive"
                            aria-label={`Excluir ${selectedProducts.size} itens selecionados`}
                            onClick={handleBulkDelete}
                            className="h-11 px-4 rounded-[var(--radius-panel)] gap-2 animate-in fade-in"
                        >
                            <Trash2 className="w-4 h-4" />
                            <span className="hidden sm:inline">Excluir ({selectedProducts.size})</span>
                        </Button>
                    )}
                    {showProductSearch && (
                        <div className="w-full max-w-[450px] min-w-0 animate-in slide-in-from-right-4 duration-300">
                            <ProductSearch onSelect={(p) => setSelectedCatalogProduct(p as CatalogProductOption)} />
                        </div>
                    )}

                    {isEditing && (
                        <>
                            {!showProductSearch && (
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setTargetImportProductId(null);
                                        setShowImportModal(true);
                                    }}
                                    className="border-input hover:bg-accent hover:text-accent-foreground h-11 px-6 rounded-[var(--radius-panel)] font-bold text-metadata-ui ds-case-default tracking-normal transition-all hover:border-primary/30"
                                >
                                    <FileSpreadsheet className="w-4 h-4 mr-2 text-primary" />
                                    Importar
                                </Button>
                            )}

                            <Button
                                type="button"
                                variant={showProductSearch ? 'outline' : 'default'}
                                aria-expanded={showProductSearch}
                                className={showProductSearch ? 'text-foreground' : undefined}
                                onClick={handleAddProduct}
                            >
                                {showProductSearch ? <X className="w-4 h-4 mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
                                {showProductSearch ? 'Cancelar' : 'Adicionar Item'}
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {isEditing && selectedCatalogProduct && (
                <DealCatalogProductBanner
                    dealId={deal.id}
                    product={selectedCatalogProduct}
                    quantity={newProductQuantity}
                    onQuantityChange={setNewProductQuantity}
                    onConfirmAdd={handleConfirmAddProduct}
                />
            )}

            <div role="region" aria-label="Itens da oportunidade" tabIndex={0} className="bg-card rounded-[var(--radius-panel)] border border-border shadow-control-ui flex-none min-w-0 overflow-x-auto custom-scrollbar focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <table className="w-full min-w-[var(--ds-deal-products-table-min-width)] text-left table-fixed">
                        <thead className="text-metadata-ui text-muted-foreground ds-case-default font-bold tracking-normal bg-muted/30">
                            <tr>
                                <th className="w-10" />
                                <th className="pl-6 py-5 w-16 text-center">
                                    <div className="flex flex-col items-center gap-1">
                                        {isEditing && <span className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal">Sel.</span>}
                                    </div>
                                </th>
                                <th className="px-4 py-5 text-left text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal">Produto / SKU</th>
                                <th className="px-4 py-5 text-center text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal w-24">Qtd</th>
                                <th className="px-4 py-5 text-right text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal w-32">Preço Unit.</th>
                                <th className="px-6 py-5 text-right text-metadata-ui font-bold text-foreground ds-case-default tracking-normal w-32">Total</th>
                                <th scope="col" className="w-16 text-center">Ações</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            <SortableContext items={dealProducts.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                                {dealProducts.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-6 py-12 text-center">
                                            <div className="flex flex-col items-center justify-center space-y-4">
                                                <Package className="h-10 w-10 text-muted-foreground/50" />
                                                <p className="text-body-ui font-bold text-muted-foreground ds-case-default tracking-normal">Nenhum produto adicionado</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : dealProducts.map((product, index) => (
                                    <SortableProductRow
                                        key={product.id}
                                        product={product}
                                        isEditing={isEditing}
                                        isFirst={index === 0}
                                        isLast={index === dealProducts.length - 1}
                                        selectedProducts={selectedProducts}
                                        toggleSelectProduct={toggleSelectProduct}
                                        toggleProductExpansion={toggleProductExpansion}
                                        expandedProducts={expandedProducts}
                                        handleUpdateProduct={handleUpdateProduct}
                                        handleInputKeyDown={() => {}}
                                        handleRemoveProduct={handleRemoveProduct}
                                        moveProduct={() => {}}
                                        dealOwner={deal.owner_profile || deal.owner}
                                        editedDeal={deal}
                                        setEditedDeal={setDeal}
                                        setShowImportModal={setShowImportModal}
                                        setTargetImportProductId={setTargetImportProductId}
                                        onEnableEdit={() => setIsEditing(true)}
                                        distributors={distributors}
                                        previousProduct={index > 0 ? dealProducts[index - 1] : undefined}
                                        onLink={handleLinkProduct}
                                        onUnlink={handleUnlinkProduct}
                                    />
                                ))}
                            </SortableContext>
                        </tbody>
                        <DealProductsFooter products={dealProducts} />
                    </table>
                </DndContext>
            </div>

            {showImportModal && (
                <ImportDealProductsModal
                    onClose={() => {
                        setShowImportModal(false);
                        setTargetImportProductId(null);
                    }}
                    targetProduct={dealProducts.find((p) => p.id === targetImportProductId)}
                    onImport={handleImportProducts}
                />
            )}
        </TabsContent>
    );
}
