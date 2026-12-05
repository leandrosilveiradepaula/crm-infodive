import React, { useMemo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Deal, ProductTechDetail } from '@/types/deal';
import {
    parseProductDetailsList,
    type DealOwnerLike,
    type DistributorAccountLike,
} from '@/utils/productFinancialCalculations';
import { ProductRowHeader } from './product-row/ProductRowHeader';
import { ProductFinancialDetails } from './product-row/ProductFinancialDetails';

export interface ProductItem {
    id: string;
    sku?: string;
    name: string;
    display_name?: string | null;
    description?: string;
    quantity: number;
    unit_price: number;
    cost?: number;
    margin?: number;
    category?: string;
    subcategory?: string;
    custom_label?: string | null;
    is_usd?: boolean;
    usd_cost?: number | null;
    exchange_rate?: number | null;
    present_in_usd?: boolean;
    is_bid?: boolean;
    bid_number?: string;
    bid_validity?: string;
    external_id?: string;
    expiration_date?: string;
    details?: ProductTechDetail[];
    billing_type?: 'direct' | 'indirect';
    distributor_id?: string;
    distributor_cnpj?: string;
    is_optional?: boolean;
    parent_id?: string | null;
    duration?: number | null;
    duration_unit?: string | null;
    catalog_description?: string;
    show_sku_on_proposal?: boolean;
    show_description_on_proposal?: boolean;
    pricing_model?: 'one_time' | 'monthly' | 'annual' | null;
}

export type ProductFieldUpdater = (prodId: string, field: keyof ProductItem, value: unknown) => void;

interface SortableProductRowProps {
    product: ProductItem;
    isEditing: boolean;
    isFirst: boolean;
    isLast: boolean;
    selectedProducts: Set<string>;
    toggleSelectProduct: (productId: string) => void;
    toggleProductExpansion: (productId: string) => void;
    expandedProducts: Set<string>;
    handleUpdateProduct: ProductFieldUpdater;
    handleInputKeyDown: (e: React.KeyboardEvent) => void;
    handleRemoveProduct: (prodId: string) => void;
    moveProduct: (id: string, direction: 'up' | 'down') => void;
    dealOwner: DealOwnerLike;
    editedDeal: Deal;
    setEditedDeal: React.Dispatch<React.SetStateAction<Deal>>;
    setShowImportModal: (show: boolean) => void;
    setTargetImportProductId: (id: string | null) => void;
    onEnableEdit: () => void;
    distributors?: DistributorAccountLike[];
    previousProduct?: ProductItem;
    onLink?: (childId: string, parentId: string) => void;
    onUnlink?: (childId: string) => void;
}

export const SortableProductRow = ({
    product,
    isEditing,
    isFirst,
    isLast,
    selectedProducts,
    toggleSelectProduct,
    toggleProductExpansion,
    expandedProducts,
    handleUpdateProduct,
    handleInputKeyDown,
    handleRemoveProduct,
    moveProduct,
    dealOwner,
    editedDeal,
    setEditedDeal,
    setShowImportModal,
    setTargetImportProductId,
    onEnableEdit,
    distributors = [],
    previousProduct,
    onLink,
    onUnlink,
}: SortableProductRowProps) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: product.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 100 : 1,
        position: 'relative' as const,
    };

    const details = useMemo(() => parseProductDetailsList(product), [product]);

    return (
        <React.Fragment>
            <ProductRowHeader
                product={product}
                isEditing={isEditing}
                isFirst={isFirst}
                isLast={isLast}
                selectedProducts={selectedProducts}
                toggleSelectProduct={toggleSelectProduct}
                toggleProductExpansion={toggleProductExpansion}
                expandedProducts={expandedProducts}
                handleUpdateProduct={handleUpdateProduct}
                handleRemoveProduct={handleRemoveProduct}
                moveProduct={moveProduct}
                previousProduct={previousProduct}
                onLink={onLink}
                onUnlink={onUnlink}
                setNodeRef={setNodeRef}
                style={style}
                attributes={attributes}
                listeners={listeners}
                isDragging={isDragging}
                handleInputKeyDown={handleInputKeyDown}
            />
            {expandedProducts.has(product.id) && (
                <ProductFinancialDetails
                    product={product}
                    isEditing={isEditing}
                    handleUpdateProduct={handleUpdateProduct}
                    handleInputKeyDown={handleInputKeyDown}
                    editedDeal={editedDeal}
                    setEditedDeal={setEditedDeal}
                    dealOwner={dealOwner}
                    setShowImportModal={setShowImportModal}
                    setTargetImportProductId={setTargetImportProductId}
                    distributors={distributors}
                    onEnableEdit={onEnableEdit}
                    details={details}
                />
            )}
        </React.Fragment>
    );
};
