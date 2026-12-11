import React from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TechnicalDetailsEditor } from '../TechnicalDetailsEditor';
import type { ProductTechDetail } from '@/types/deal';
import {
    computeProductFinancialMetrics,
    formatBrlCurrency,
    type DistributorAccountLike,
} from '@/utils/productFinancialCalculations';
import type { ProductItem, ProductFieldUpdater } from '../SortableProductRow';
import { ProductSourcingColumn } from './ProductSourcingColumn';
import { ProductPricingColumn } from './ProductPricingColumn';
import { ProductRegistrationColumn } from './ProductRegistrationColumn';

interface ProductFinancialDetailsProps {
    product: ProductItem;
    isEditing: boolean;
    handleUpdateProduct: ProductFieldUpdater;
    handleInputKeyDown: (e: React.KeyboardEvent) => void;
    setShowImportModal: (show: boolean) => void;
    setTargetImportProductId: (id: string | null) => void;
    distributors: DistributorAccountLike[];
    onEnableEdit: () => void;
    details: ProductTechDetail[];
}

export function ProductFinancialDetails({
    product,
    isEditing,
    handleUpdateProduct,
    handleInputKeyDown,
    setShowImportModal,
    setTargetImportProductId,
    distributors,
    onEnableEdit,
    details,
}: ProductFinancialDetailsProps) {
    const { totalCost, grossMargin, totalSales } = computeProductFinancialMetrics(product);

    return (
        <tr className="bg-primary/5 animate-in fade-in slide-in-from-top-2 duration-200">
            <td colSpan={7} className="px-12 py-6 border-b border-border">
                <div className="space-y-8">
                    <div className="flex items-center justify-between mb-2">
                        <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal">Detalhes Financeiros</p>
                        {isEditing && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setTargetImportProductId(product.id);
                                    setShowImportModal(true);
                                }}
                                className="gap-1.5 h-8 text-metadata-ui ds-case-default font-bold text-primary border-primary/20 hover:bg-primary hover:text-primary-foreground"
                            >
                                <FileSpreadsheet className="h-3 w-3" />
                                Importar Planilha
                            </Button>
                        )}
                    </div>

                    {/* Financial Summary Row */}
                    <div className="flex items-center gap-4 bg-muted/60 border border-border rounded-[var(--radius-panel)] p-4 mb-6">
                        <div className="flex-1">
                            <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1">Custo Total</p>
                            <p className="text-body-ui font-bold text-foreground">{formatBrlCurrency(totalCost)}</p>
                        </div>
                        <div className="flex-1 border-l border-border pl-4">
                            <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1">Margem Bruta</p>
                            <div className="flex items-center gap-2">
                                <p className="text-body-ui font-bold text-success-readable dark:text-success-readable">
                                    {formatBrlCurrency(grossMargin)}
                                </p>
                                <Badge variant="outline" className="text-metadata-ui font-mono text-muted-foreground bg-background">
                                    {product.margin?.toFixed(2)}%
                                </Badge>
                            </div>
                        </div>
                        <div className="flex-1 border-l border-border pl-4">
                            <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1">Total Venda</p>
                            <p className="text-section-title font-bold text-primary">{formatBrlCurrency(totalSales)}</p>
                        </div>
                    </div>

                    {/* Main 3-column grid */}
                    <div className="grid grid-cols-3 gap-8 animate-in fade-in slide-in-from-top-1 duration-300">
                        <ProductSourcingColumn
                            product={product}
                            isEditing={isEditing}
                            distributors={distributors}
                            handleUpdateProduct={handleUpdateProduct}
                            handleInputKeyDown={handleInputKeyDown}
                        />
                        <ProductPricingColumn
                            product={product}
                            isEditing={isEditing}
                            onEnableEdit={onEnableEdit}
                            handleUpdateProduct={handleUpdateProduct}
                            handleInputKeyDown={handleInputKeyDown}
                        />
                        <ProductRegistrationColumn
                            product={product}
                            isEditing={isEditing}
                            handleUpdateProduct={handleUpdateProduct}
                            handleInputKeyDown={handleInputKeyDown}
                        />
                    </div>
                </div>

                {/* Product Details Table - Full Width */}
                <div className="pt-4">
                    {isEditing ? (
                        <TechnicalDetailsEditor
                            details={details}
                            parentQuantity={product.quantity || 1}
                            onChange={(newDetails) => handleUpdateProduct(product.id, 'description', JSON.stringify(newDetails))}
                        />
                    ) : (
                        <div>
                            <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-2">Composição Técnica Definida</p>
                            <div className="bg-card border border-border rounded-[var(--radius-panel)] p-4">
                                {details.length === 0 ? (
                                    <p className="text-body-ui text-muted-foreground">Nenhum detalhe técnico.</p>
                                ) : (
                                    <ul className="space-y-1">
                                        {details
                                            .filter((d) => d.is_visible_on_proposal !== false)
                                            .map((d, i) => (
                                                <li key={i} className="text-body-ui text-foreground flex items-center justify-between">
                                                    <span><span className="text-muted-foreground mr-2">{d.quantity}x</span> {d.description}</span>
                                                    {d.is_highlighted_on_grid && (
                                                        <Badge variant="outline" className="text-metadata-ui bg-primary/10 text-primary border-primary/20 ds-case-default">
                                                            Destacado: {d.grid_label || 'Sim'}
                                                        </Badge>
                                                    )}
                                                </li>
                                            ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </td>
        </tr>
    );
}
