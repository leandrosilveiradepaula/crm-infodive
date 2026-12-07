'use client';

import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { ChevronDown, ChevronUp, Plus, Target, Trash2 } from 'lucide-react';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';
import type { PlanningCostItem } from '@/utils/planningCalculations';

interface PlanningCostsAccordionProps {
    isExpanded: boolean;
    onExpand: () => void;
    fixedCostItems: PlanningCostItem[];
    variableCostItems: PlanningCostItem[];
    totalOpEx: number;
    totalVariablePercent: number;
    onFixedCostsChange: (items: PlanningCostItem[]) => void;
    onVariableCostsChange: (items: PlanningCostItem[]) => void;
}

export function PlanningCostsAccordion({
    isExpanded,
    onExpand,
    fixedCostItems,
    variableCostItems,
    totalOpEx,
    totalVariablePercent,
    onFixedCostsChange,
    onVariableCostsChange,
}: PlanningCostsAccordionProps) {
    return (
        <div className="bg-card rounded-[var(--radius-panel)] border border-border shadow-control-ui overflow-hidden">
            <button
                type="button"
                aria-expanded={isExpanded}
                onClick={onExpand}
                className={`w-full flex justify-between items-center px-6 py-4 focus:outline-none transition-colors ${isExpanded ? 'bg-muted/10' : 'hover:bg-muted/30'}`}
            >
                <h3 className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal flex items-center gap-2.5">
                    <Target className="h-4 w-4 text-warning-readable opacity-80" />
                    3. Custos Operacionais (Fixos/Var)
                </h3>
                {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground/50" /> : <ChevronDown className="h-4 w-4 text-muted-foreground/50" />}
            </button>

            {isExpanded && (
                <div className="p-6 pt-2 border-t border-border/50 space-y-6 animate-in slide-in-from-top-2 duration-300">
                    <div>
                        <div className="flex justify-between items-center mb-2">
                            <h3 className="text-body-ui font-bold text-muted-foreground flex items-center gap-2">
                                Custos Fixos Totais
                            </h3>
                            <div className="flex items-center gap-4">
                                <span className="text-metadata-ui font-bold text-success-readable">
                                    {totalOpEx.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onFixedCostsChange([...fixedCostItems, { id: Date.now().toString(), name: 'Novo Custo', value: 0 }])}
                                    className="p-1 hover:bg-muted rounded text-primary transition-colors"
                                    title="Adicionar Custo Fixo"
                                >
                                    <Plus className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            {fixedCostItems.map((item, idx) => (
                                <div key={item.id} className="flex gap-2 text-metadata-ui group items-center">
                                    <input
                                        aria-label={`Descrição do custo fixo ${item.name}`}
                                        className="flex-1 bg-transparent border-b border-border/50 text-muted-foreground focus:text-foreground focus:border-primary outline-none py-1 ds-type-control"
                                        value={item.name}
                                        onChange={(e) => {
                                            const arr = fixedCostItems.map((entry, i) =>
                                                i === idx ? { ...entry, name: e.target.value } : entry,
                                            );
                                            onFixedCostsChange(arr);
                                        }}
                                    />
                                    <div className="w-24">
                                        <ThemeCurrencyInput
                                            aria-label={`Valor mensal do custo fixo ${item.name}`}
                                            className="w-full bg-transparent border-b border-t-0 border-r-0 border-l-0 border-border/50 rounded-none text-right font-medium focus:ring-0 focus:border-primary outline-none py-0.5 h-auto pl-6"
                                            value={item.value}
                                            onChange={(e) => {
                                                const arr = fixedCostItems.map((entry, i) =>
                                                    i === idx ? { ...entry, value: Number(e.target.value) } : entry,
                                                );
                                                onFixedCostsChange(arr);
                                            }}
                                        />
                                    </div>
                                    <RowActionsMenu
                                        label={`Ações do custo fixo ${item.name}`}
                                        actions={[
                                            {
                                                label: 'Remover custo fixo',
                                                icon: Trash2,
                                                destructive: true,
                                                onAction: () => onFixedCostsChange(fixedCostItems.filter((_, i) => i !== idx)),
                                            },
                                        ]}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="pt-4 border-t border-border/50">
                        <div className="flex justify-between items-center mb-2">
                            <h3 className="text-body-ui font-bold text-muted-foreground flex items-center gap-2">
                                Descontos / Custos Variáveis
                            </h3>
                            <div className="flex items-center gap-4">
                                <span className="text-metadata-ui font-bold text-warning-readable">
                                    {totalVariablePercent.toFixed(1)}%
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onVariableCostsChange([...variableCostItems, { id: Date.now().toString(), name: 'Novo Custo Var.', value: 0 }])}
                                    className="p-1 hover:bg-muted rounded text-primary transition-colors"
                                    title="Adicionar Custo Variável"
                                >
                                    <Plus className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            {variableCostItems.map((item, idx) => (
                                <div key={item.id} className="flex gap-2 text-metadata-ui group items-center">
                                    <input
                                        aria-label={`Descrição do custo variável ${item.name}`}
                                        className="flex-1 bg-transparent border-b border-border/50 text-muted-foreground focus:text-foreground focus:border-primary outline-none py-1 ds-type-control"
                                        value={item.name}
                                        onChange={(e) => {
                                            const arr = variableCostItems.map((entry, i) =>
                                                i === idx ? { ...entry, name: e.target.value } : entry,
                                            );
                                            onVariableCostsChange(arr);
                                        }}
                                    />
                                    <div className="relative w-20">
                                        <input
                                            type="number"
                                            aria-label={`Percentual do custo variável ${item.name}`}
                                            className="w-full bg-transparent border-b border-border/50 text-right focus:border-primary outline-none py-1 pr-4 ds-type-control"
                                            value={item.value}
                                            onChange={(e) => {
                                                const arr = variableCostItems.map((entry, i) =>
                                                    i === idx ? { ...entry, value: Number(e.target.value) } : entry,
                                                );
                                                onVariableCostsChange(arr);
                                            }}
                                        />
                                        <span className="absolute right-0 top-1 text-muted-foreground text-metadata-ui">%</span>
                                    </div>
                                    <RowActionsMenu
                                        label={`Ações do custo variável ${item.name}`}
                                        actions={[
                                            {
                                                label: 'Remover custo variável',
                                                icon: Trash2,
                                                destructive: true,
                                                onAction: () => onVariableCostsChange(variableCostItems.filter((_, i) => i !== idx)),
                                            },
                                        ]}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
