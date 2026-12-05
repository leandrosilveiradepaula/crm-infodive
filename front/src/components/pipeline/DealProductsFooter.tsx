import React from 'react';
import { formatCurrency } from '@/utils/format';
import { calculateDealTotalCost, calculateDealValue } from '@/utils/dealCalculations';
import { calculateDealOverallMarginPercent } from '@/utils/productFinancialCalculations';
import type { DealProduct } from '@/types/deal';

interface DealProductsFooterProps {
    products: DealProduct[];
}

export function DealProductsFooter({ products }: DealProductsFooterProps) {
    const totalCost = calculateDealTotalCost(products);
    const totalSales = calculateDealValue(products);
    const marginPercent = calculateDealOverallMarginPercent(totalCost, totalSales);

    return (
        <tfoot className="bg-muted/30 border-t border-border">
            <tr className="bg-card/50">
                <td className="w-10" />
                <td colSpan={2} className="px-6 py-6 align-top" />
                <td colSpan={3} className="px-6 py-6 align-top">
                    <div className="flex items-start justify-end gap-20">
                        <div className="flex flex-col items-end gap-1">
                            <span className="text-body-ui font-semibold text-muted-foreground">
                                {formatCurrency(totalCost)}
                            </span>
                            <p className="text-metadata-ui text-muted-foreground font-bold ds-case-default tracking-normal">Custo Total</p>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                            <div className="flex flex-col items-end">
                                <span className="text-page-title font-semibold text-primary tracking-normal whitespace-nowrap">
                                    {formatCurrency(totalSales)}
                                </span>
                                <p className="text-metadata-ui text-primary font-bold ds-case-default tracking-normal">Valor de Venda</p>
                            </div>

                            <div className="flex items-center gap-2 px-2 py-1 bg-success/10 rounded-[var(--radius-control)] border border-success/20">
                                <span className="text-metadata-ui font-bold text-success-readable">
                                    {totalSales === 0 ? '0.0%' : `${marginPercent.toFixed(1)} % `}
                                </span>
                                <span className="text-metadata-ui font-bold text-success-readable ds-case-default">Margem</span>
                            </div>
                        </div>
                    </div>
                </td>
                <td className="w-10" />
            </tr>
        </tfoot>
    );
}
