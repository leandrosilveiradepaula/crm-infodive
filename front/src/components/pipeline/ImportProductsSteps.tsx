'use client';

import React from 'react';
import { X } from 'lucide-react';
import type { ColumnMapping } from '@/utils/excelParser';
import type { Product } from '@/types/product';
import { DealProductMapper } from './DealProductMapper';
import { ProductSearch } from './ProductSearch';
import type { ProductItem, SpreadsheetRow } from './importDealProductsHelpers';

interface ImportMappingStepProps {
    headers: string[];
    rows: SpreadsheetRow[];
    mapping: ColumnMapping;
    onMappingChange: (mapping: ColumnMapping) => void;
    targetProduct?: ProductItem;
    isBundle: boolean;
    onBundleChange: (value: boolean) => void;
    selectedBundleProduct: Product | null;
    onSelectBundleProduct: (product: Product | null) => void;
    importPrices: boolean;
    onImportPricesChange: (value: boolean) => void;
    importAsSingleUnit: boolean;
    onImportAsSingleUnitChange: (value: boolean) => void;
    onBack: () => void;
    onContinue: () => void;
}

export function ImportMappingStep({
    headers,
    rows,
    mapping,
    onMappingChange,
    targetProduct,
    isBundle,
    onBundleChange,
    selectedBundleProduct,
    onSelectBundleProduct,
    importPrices,
    onImportPricesChange,
    importAsSingleUnit,
    onImportAsSingleUnitChange,
    onBack,
    onContinue,
}: ImportMappingStepProps) {
    return (
        <div className="p-8 space-y-6">
            <DealProductMapper
                headers={headers}
                mapping={mapping}
                onMappingChange={onMappingChange}
                previewRows={rows.slice(0, 4)}
            />

            {targetProduct ? (
                <div className="bg-primary/10 border border-primary/20 rounded-[var(--radius-panel)] p-4">
                    <p className="text-metadata-ui text-primary font-bold ds-case-default tracking-normal mb-2">Importando dados para:</p>
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 bg-primary/20 rounded-[var(--radius-control)] flex items-center justify-center text-primary font-semibold">
                            {targetProduct.name.charAt(0)}
                        </div>
                        <div>
                            <h4 className="text-body-ui font-bold text-foreground leading-normal">{targetProduct.name}</h4>
                            <p className="text-metadata-ui text-muted-foreground font-mono mt-1">{targetProduct.sku}</p>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="space-y-3">
                    <div className="bg-muted/30 border border-border rounded-[var(--radius-panel)] p-4">
                        <div className="flex items-center gap-3 mb-3">
                            <input
                                type="checkbox"
                                id="isBundle"
                                checked={isBundle}
                                onChange={(e) => onBundleChange(e.target.checked)}
                                className="rounded border-border bg-card text-primary focus:ring-primary"
                            />
                            <label htmlFor="isBundle" className="text-body-ui font-bold text-foreground cursor-pointer select-none">
                                Agrupar itens em um único produto (Bundle)
                            </label>
                        </div>

                        {isBundle && (
                            <div className="animate-in fade-in slide-in-from-top-2 duration-200 pl-7">
                                {selectedBundleProduct ? (
                                    <div className="bg-card border border-border rounded-[var(--radius-panel)] p-3 flex items-center justify-between group hover:border-primary/50 transition-colors">
                                        <div>
                                            <h4 className="text-body-ui font-bold text-foreground">{selectedBundleProduct.name}</h4>
                                            <p className="text-metadata-ui text-muted-foreground font-mono">{selectedBundleProduct.sku}</p>
                                        </div>
                                        <button onClick={() => onSelectBundleProduct(null)} className="p-1.5 hover:bg-destructive/10 hover:text-destructive-readable text-muted-foreground rounded-[var(--radius-control)]">
                                            <X className="h-4 w-4" />
                                        </button>
                                    </div>
                                ) : (
                                    <ProductSearch onSelect={(product) => onSelectBundleProduct(product)} />
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div className="bg-muted/30 border border-border rounded-[var(--radius-panel)] p-4 space-y-3">
                <div className="flex items-center gap-3">
                    <input
                        type="checkbox"
                        id="importPrices"
                        checked={importPrices}
                        onChange={(e) => onImportPricesChange(e.target.checked)}
                        className="rounded border-border bg-card text-primary focus:ring-primary"
                    />
                    <label htmlFor="importPrices" className="text-body-ui font-bold text-foreground cursor-pointer">
                        Importar Custos/Preços da Origem
                    </label>
                </div>
                {!targetProduct && !isBundle && (
                    <div className="flex items-center gap-3 pl-7">
                        <input
                            type="checkbox"
                            id="importAsSingleUnit"
                            checked={importAsSingleUnit}
                            onChange={(e) => onImportAsSingleUnitChange(e.target.checked)}
                            className="rounded border-border bg-card text-primary"
                        />
                        <label htmlFor="importAsSingleUnit" className="text-metadata-ui text-muted-foreground font-bold">
                            Consolidar quantidade em 1 unidade (Totalizar Custo)
                        </label>
                    </div>
                )}
            </div>

            <div className="flex gap-3">
                <button onClick={onBack} className="flex-1 bg-muted text-foreground border border-border hover:bg-muted/80 px-6 py-4 rounded-[var(--radius-panel)] font-semibold text-body-ui ds-case-default tracking-normal transition-colors">Voltar</button>
                <button
                    onClick={onContinue}
                    disabled={!mapping.name || !mapping.cost || (isBundle && !selectedBundleProduct)}
                    className="flex-1 bg-primary text-white px-6 py-4 rounded-[var(--radius-panel)] font-semibold text-body-ui ds-case-default tracking-normal shadow-card-ui shadow-primary/30 hover:bg-primary disabled:opacity-50 transition-colors"
                >
                    Continuar
                </button>
            </div>
        </div>
    );
}

interface ImportPreviewStepProps {
    previewProducts: ProductItem[];
    onBack: () => void;
    onConfirm: () => void;
}

export function ImportPreviewStep({ previewProducts, onBack, onConfirm }: ImportPreviewStepProps) {
    return (
        <div className="p-8">
            <div className="bg-card border border-border rounded-[var(--radius-panel)] overflow-hidden max-h-[50vh] overflow-y-auto mb-6">
                <table className="w-full text-left">
                    <thead className="bg-muted sticky top-0">
                        <tr>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default">Produto</th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default text-right">Qtd</th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default text-right">Total</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {previewProducts.map((p, i) => (
                            <tr key={i} className="hover:bg-muted/50 transition-colors">
                                <td className="px-4 py-3 text-body-ui text-foreground font-bold">{p.name}</td>
                                <td className="px-4 py-3 text-body-ui text-muted-foreground text-right">{p.quantity}</td>
                                <td className="px-4 py-3 text-body-ui text-primary font-bold text-right">
                                    {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((p.cost || 0) * p.quantity)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="flex gap-3">
                <button onClick={onBack} className="flex-1 bg-muted text-foreground border border-border hover:bg-muted/80 px-6 py-4 rounded-[var(--radius-panel)] font-semibold text-body-ui ds-case-default tracking-normal transition-colors">Voltar</button>
                <button onClick={onConfirm} className="flex-1 bg-primary text-white px-6 py-4 rounded-[var(--radius-panel)] font-semibold text-body-ui ds-case-default tracking-normal shadow-card-ui hover:bg-primary transition-colors">Importar</button>
            </div>
        </div>
    );
}
