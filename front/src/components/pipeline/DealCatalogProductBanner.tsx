'use client';

import React from 'react';
import { Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Product } from '@/types/product';
import { SupplierCostReferences } from './product-row/SupplierCostReferences';

export interface CatalogProductOption extends Product {
    price?: number | null;
    cost?: number | null;
    duration?: number | null;
    duration_unit?: string | null;
    show_sku_on_proposal?: boolean;
    pricing_model?: 'one_time' | 'monthly' | 'annual';
}

interface DealCatalogProductBannerProps {
    dealId: string;
    product: CatalogProductOption;
    quantity: number;
    onQuantityChange: (qty: number) => void;
    onConfirmAdd: () => void;
}

export function DealCatalogProductBanner({
    dealId,
    product,
    quantity,
    onQuantityChange,
    onConfirmAdd,
}: DealCatalogProductBannerProps) {
    return (
        <div className="mb-6 shrink-0 space-y-[var(--ds-deal-section-gap)] animate-in fade-in slide-in-from-top-4 duration-300">
            <div className="bg-muted/50 border border-border rounded-[var(--radius-panel)] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="h-12 w-12 shrink-0 bg-primary/10 rounded-[var(--radius-control)] flex items-center justify-center">
                        <Package className="h-6 w-6 text-primary" />
                    </div>
                    <div className="min-w-0">
                        <h4 className="text-body-ui font-semibold text-foreground ds-case-default tracking-normal [overflow-wrap:anywhere]">{product.name}</h4>
                        <div className="flex flex-wrap items-center gap-2 mt-1 [overflow-wrap:anywhere]">
                            <span className="text-metadata-ui text-muted-foreground font-mono bg-muted px-1.5 py-0.5 rounded tracking-normal">{product.sku}</span>
                            <span className="text-metadata-ui text-primary font-bold bg-primary/10 px-1.5 py-0.5 rounded">{product.brand}</span>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right">
                        <label htmlFor={`catalog-quantity-${dealId}`} className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal block mb-1">Quantidade</label>
                        <Input
                            id={`catalog-quantity-${dealId}`}
                            type="number"
                            min="1"
                            value={quantity}
                            onChange={(e) => onQuantityChange(parseInt(e.target.value, 10) || 1)}
                            className="h-9 w-24 bg-background border-input text-center font-bold text-foreground focus:ring-primary"
                            onFocus={(e) => e.target.select()}
                        />
                    </div>
                    <Button
                        onClick={onConfirmAdd}
                        className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold text-metadata-ui ds-case-default tracking-normal px-8 shadow-card-ui shadow-primary/20 rounded-[var(--radius-panel)]"
                    >
                        Incluir na Oportunidade
                    </Button>
                </div>
            </div>
            {(product.price == null || product.cost == null) && (
                <p className="ds-type-body text-muted-foreground py-2">
                    O catálogo não possui todos os valores financeiros. Defina o custo e o preço de venda na oportunidade antes de concluir a precificação.
                </p>
            )}
            <SupplierCostReferences key={product.id} productId={product.id} />
        </div>
    );
}
