'use client';

import React from 'react';
import { Truck, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/utils/format';

interface StepSummaryProps {
    totalValue: number;
    distributorCount: number;
}

export function StepSummary({ totalValue, distributorCount }: StepSummaryProps) {
    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-muted/50 rounded-[var(--radius-panel)] border border-border">
                    <p className="text-metadata-ui ds-case-default font-bold text-muted-foreground tracking-normal mb-1">Valor Total</p>
                    <p className="text-section-title font-semibold text-foreground">{formatCurrency(totalValue)}</p>
                </div>
                <div className="p-4 bg-muted/50 rounded-[var(--radius-panel)] border border-border">
                    <p className="text-metadata-ui ds-case-default font-bold text-muted-foreground tracking-normal mb-1">Distribuidores</p>
                    <p className="text-section-title font-semibold text-foreground">{distributorCount || 'Venda Direta'}</p>
                </div>
            </div>

            <section className="space-y-3">
                <h4 className="text-metadata-ui font-bold text-foreground flex items-center gap-2">
                    <Truck className="w-4 h-4 text-success-readable" />
                    Fluxo de Pedidos
                </h4>
                <div className="text-body-ui text-muted-foreground leading-relaxed">
                    {distributorCount > 0 ? (
                        <p>
                            O sistema irá gerar <strong>{distributorCount} pedido(s) de venda</strong> automaticamente,
                            separados por cada distribuidor identificado nos produtos.
                        </p>
                    ) : (
                        <p>Esta é uma venda <strong>direta</strong>. Um pedido de faturamento direto será gerado.</p>
                    )}
                </div>
            </section>

            <section className="p-4 bg-warning-subtle dark:bg-warning-subtle border border-warning dark:border-warning/50 rounded-[var(--radius-panel)]">
                <div className="flex gap-3">
                    <AlertTriangle className="w-5 h-5 text-warning-readable shrink-0" />
                    <div className="text-metadata-ui text-warning-readable dark:text-warning-readable">
                        <p className="font-bold mb-1">Verificação Final</p>
                        <p>Certifique-se de que todos os produtos e margens estão corretos. Uma vez consolidada, a oportunidade não poderá ser reaberta sem permissão administrativa.</p>
                    </div>
                </div>
            </section>
        </div>
    );
}
