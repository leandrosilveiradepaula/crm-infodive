import React from 'react';
import { toast } from 'sonner';
import { FileSpreadsheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { TechnicalDetailsEditor } from '../TechnicalDetailsEditor';
import { calculateDealCommission } from '@/utils/commissionCalculator';
import { updateDeal } from '@/api-clients/pipeline';
import type { Deal, ProductTechDetail } from '@/types/deal';
import {
    computeProductFinancialMetrics,
    formatBrlCurrency,
    getOwnerFirstName,
    type DealOwnerLike,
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
    editedDeal: Deal;
    setEditedDeal: React.Dispatch<React.SetStateAction<Deal>>;
    dealOwner: DealOwnerLike;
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
    editedDeal,
    setEditedDeal,
    dealOwner,
    setShowImportModal,
    setTargetImportProductId,
    distributors,
    onEnableEdit,
    details,
}: ProductFinancialDetailsProps) {
    const ownerName = getOwnerFirstName(dealOwner);

    const [localDeduction, setLocalDeduction] = React.useState<number>(
        editedDeal.commission_deduction ?? 21,
    );
    const lastDealId = React.useRef<string>(editedDeal.id);
    const lastEditingState = React.useRef<boolean>(isEditing);

    React.useEffect(() => {
        const dealChanged = lastDealId.current !== editedDeal.id;
        const justEnteredEditMode = isEditing && !lastEditingState.current;

        if (dealChanged || justEnteredEditMode) {
            setLocalDeduction(editedDeal.commission_deduction ?? 21);
        }

        lastDealId.current = editedDeal.id;
        lastEditingState.current = isEditing;
    }, [editedDeal.id, editedDeal.commission_deduction, isEditing]);

    const { totalCost, grossMargin, totalSales } = computeProductFinancialMetrics(product);
    const ownerRules = typeof dealOwner === 'object' && dealOwner ? dealOwner.commission_rules : undefined;
    const ownerRate = typeof dealOwner === 'object' && dealOwner && 'commission_rate' in dealOwner
        ? (dealOwner.commission_rate || 0)
        : 0;

    const commissionData = calculateDealCommission(
        {
            ...editedDeal,
            commission_deduction: localDeduction,
            deal_products: [{
                id: product.id,
                organization_id: editedDeal.organization_id,
                deal_id: editedDeal.id,
                name: product.name,
                margin: product.margin || 0,
                unit_price: product.unit_price || 0,
                cost: product.cost || 0,
                quantity: product.quantity || 0,
                category: product.category,
            }],
        },
        ownerRules,
        ownerRate,
    );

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

                    {/* Commission & Deduction Block */}
                    <div className="ds-gradient-context from-success-subtle to-transparent border border-success/20 rounded-[var(--radius-panel)] p-4 mb-6 relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-success-subtle blur-[50px] rounded-full pointer-events-none" />

                        <div className="flex items-center gap-6 relative z-10">
                            <div className="w-32">
                                <label className="text-metadata-ui font-bold text-success-readable ds-case-default tracking-normal mb-1 block">Dedução (%)</label>
                                {isEditing ? (
                                    <div className="relative">
                                        <Input
                                            type="number"
                                            className="w-full bg-background border-success/30 rounded-[var(--radius-panel)] px-3 py-2 text-metadata-ui font-bold text-success-readable dark:text-success-readable focus:ring-success outline-none text-right pr-6"
                                            value={localDeduction}
                                            onChange={(e) => setLocalDeduction(Number(e.target.value))}
                                            onBlur={async (e) => {
                                                const val = Number(e.target.value);
                                                setEditedDeal({ ...editedDeal, commission_deduction: val });
                                                try {
                                                    await updateDeal(editedDeal.id, { commission_deduction: val });
                                                    toast.success(`Dedução atualizada para ${val}%`);
                                                } catch {
                                                    toast.error('Erro ao salvar dedução');
                                                }
                                            }}
                                        />
                                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-metadata-ui text-success-readable font-bold">%</span>
                                    </div>
                                ) : (
                                    <p className="text-body-ui font-bold text-success-readable dark:text-success-readable">{localDeduction.toFixed(1)}%</p>
                                )}
                            </div>

                            <div className="flex-1 border-l border-success/20 pl-6">
                                <label className="text-metadata-ui font-bold text-success-readable ds-case-default tracking-normal mb-1 flex items-center gap-2">
                                    Comissão Estimada ({ownerName})
                                    {commissionData.appliedRate !== undefined && (
                                        <Badge variant="outline" className="text-metadata-ui font-semibold text-success-readable bg-success-subtle border-success/20 h-4 px-1.5">
                                            {commissionData.appliedRate}%
                                        </Badge>
                                    )}
                                </label>
                                <div className="flex items-end gap-3">
                                    <p className="text-metric-ui font-bold text-success-readable dark:text-success-readable drop-shadow-control-ui">
                                        {formatBrlCurrency(commissionData.commission)}
                                    </p>
                                    <p className="text-metadata-ui text-success-readable mb-1.5 font-bold flex items-center gap-1">
                                        Base Líquida:
                                        <span className="text-success-readable dark:text-success-readable border-b border-success/30">
                                            {formatBrlCurrency(commissionData.netMargin)}
                                        </span>
                                    </p>
                                </div>
                            </div>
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
